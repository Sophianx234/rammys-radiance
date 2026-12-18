export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { connectToDatabase } from "@/lib/connectDB";
import { Product } from "@/models/Product";
import { Category } from "@/models/Category";
import { uploadBufferToCloudinary, deleteFolderFromCloudinary, deleteFromCloudinary } from "@/lib/cloudinary";

import { logActivity } from "@/lib/logger";
import { requireAuth } from "@/lib/jwtConfig";
import DOMPurify from "isomorphic-dompurify";
import mongoose from "mongoose";
import crypto from "crypto";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await connectToDatabase();

    const { id } = await params;
    let product;

    if (/^[0-9a-fA-F]{24}$/.test(id)) {
      product = await Product.findById(id).populate("category").lean();
    } else {
      product = await Product.findOne({ slug: id }).populate("category").lean();
    }

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    return NextResponse.json(product, { status: 200 });
  } catch (err: any) {
    console.error("Error fetching product:", err);
    return NextResponse.json(
      { error: err.message || "Failed to fetch product" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, ["admin"]);
  if (auth.error) return auth.error;

  try {
    await connectToDatabase();
    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid product ID" }, { status: 400 });
    }

    const product = await Product.findById(id);
    if (product) {
      try {
        await deleteFolderFromCloudinary(`rammys-radiance/products/${product._id.toString()}`);
      } catch (e) {
        console.warn("Failed to delete product folder from Cloudinary:", e);
      }
      
      await logActivity("Delete Product", `Deleted product: ${product.name}`, id);
    }

    await Product.findByIdAndDelete(id);

    revalidatePath("/");
    revalidatePath("/products");
    revalidatePath("/admin/products");

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Failed to delete product" },
      { status: 500 }
    );
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req, ["admin", "manager"]);
  if (auth.error) return auth.error;

  try {
    await connectToDatabase();

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ error: "Invalid product ID" }, { status: 400 });
    }
    const formData = await req.formData();

    const product = await Product.findById(id);
    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    // ---------- BASIC FIELDS ----------
    const name = DOMPurify.sanitize((formData.get("name") as string) || "");
    const description = DOMPurify.sanitize((formData.get("description") as string) || "");
    const price = Number(formData.get("price"));
    const stock = Number(formData.get("stock"));
    const category = DOMPurify.sanitize((formData.get("category") as string) || "");
    const isFeatured = formData.get("isFeatured") === "true";
    const slug = DOMPurify.sanitize((formData.get("slug") as string) || "");
    const discountPrice = formData.has("discountPrice") ? Number(formData.get("discountPrice")) : undefined;
    const discountBadge = DOMPurify.sanitize((formData.get("discountBadge") as string) || "");
    const badgeColor = DOMPurify.sanitize((formData.get("badgeColor") as string) || "");

    if (!name || !description || !Number.isFinite(price) || price < 0 || !Number.isFinite(stock) || stock < 0 || !category) {
      return NextResponse.json(
        { error: "Missing or invalid required fields" },
        { status: 400 }
      );
    }

    // ---------- FEATURES ----------
    const features = (formData.getAll("features[]") as string[]).map((f) => DOMPurify.sanitize(f));

    // ---------- VARIANTS ----------
    const variants: { name: string; options: string[] }[] = [];
    const variantIndexes = new Set<number>();

    // detect indexes
    for (const key of formData.keys()) {
      const m = key.match(/variants\[(\d+)\]\[name\]/);
      if (m) variantIndexes.add(Number(m[1]));
    }

    // build objects
    variantIndexes.forEach((i) => {
      const vName = formData.get(`variants[${i}][name]`) as string;
      const vOptions = formData.getAll(
        `variants[${i}][options][]`
      ) as string[];

      if (vName && vOptions.length > 0) {
        variants.push({
          name: vName,
          options: vOptions,
        });
      }
    });

    // ---------- IMAGES (Limit to 5) ----------
    const existingImages = formData.getAll("existingImages[]") as string[];
    const newImageFiles = formData.getAll("newImages") as File[];
    
    if (existingImages.length + newImageFiles.length === 0) {
      return NextResponse.json({ error: "Product must have at least one image." }, { status: 400 });
    }
    if (existingImages.length + newImageFiles.length > 5) {
      return NextResponse.json({ error: "Maximum of 5 images allowed per product." }, { status: 400 });
    }

    // --- GARBAGE COLLECTION ---
    // If an image URL was in the DB but is no longer in the submitted existingImages[], delete it from Cloudinary
    const removedImages = product.images.filter((oldUrl: string) => !existingImages.includes(oldUrl));
    for (const url of removedImages) {
      const match = url.match(/(?:rammysradiance|rammys-radiance)\/products\/[^\/]+\/(img_\d+|[^\.]+)/);
      if (match) {
        try {
          await deleteFromCloudinary(match[0]);
        } catch (e) {
          console.warn("Failed to delete orphaned image:", match[0], e);
        }
      }
    }

    // Determine starting index for new images to avoid overwriting existing ones
    let maxIdx = 0;
    existingImages.forEach((url: string) => {
      const m = url.match(/img_(\d+)/);
      if (m && Number(m[1]) > maxIdx) maxIdx = Number(m[1]);
    });

    const uploadedNewImages: string[] = [];
    const imageHashes = new Set<string>();

    for (let i = 0; i < newImageFiles.length; i++) {
      const file = newImageFiles[i];
      const buffer = Buffer.from(await file.arrayBuffer());
      
      const hash = crypto.createHash("sha256").update(buffer).digest("hex");
      if (imageHashes.has(hash)) {
        return NextResponse.json({ error: "Duplicate images detected in your upload." }, { status: 400 });
      }
      imageHashes.add(hash);

      const uploadResult = await uploadBufferToCloudinary(
        buffer,
        `img_${maxIdx + i + 1}`,
        `products/${product._id.toString()}`
      );
      uploadedNewImages.push(uploadResult.secure_url);
    }

    const finalImages = [...existingImages, ...uploadedNewImages];

    // ---------- UPDATE PRODUCT ----------
    const updatePayload: any = {
      name,
      description,
      price,
      stock,
      inStock: stock > 0,
      category,
      features,
      variants,
      isFeatured,
      images: finalImages,
    };
    if (slug) updatePayload.slug = slug;
    updatePayload.discountPrice = discountPrice || null;
    updatePayload.discountBadge = discountBadge || "";
    if (badgeColor) updatePayload.badgeColor = badgeColor;

    const updated = await Product.findByIdAndUpdate(
      id,
      updatePayload,
      { new: true }
    );
    
    await logActivity("Update Product", `Updated product details for: ${name}`, id);

    revalidatePath("/");
    revalidatePath("/products");
    revalidatePath("/admin/products");

    return NextResponse.json(updated, { status: 200 });
  } catch (err: any) {
    console.error("Product update error:", err);
    return NextResponse.json(
      { error: err.message || "Failed to update product" },
      { status: 500 }
    );
  }
}
