import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/connectDB";
import { User } from "@/models/User";
import { Product } from "@/models/Product";
import { requireAuth } from "@/lib/jwtConfig";
import mongoose from "mongoose";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (auth.error) return auth.error;

    await connectToDatabase();

    const body = await req.json();
    const user = await User.findById(auth.user.userId);
    if (!user)
      return NextResponse.json({ message: "User not found" }, { status: 404 });

    if (!user.cart) {
      user.cart = [];
    }

    const itemsToProcess = Array.isArray(body) ? body : [body];
    for (const item of itemsToProcess) {
      const productId = item?.productId;
      const quantity = item?.quantity;

      if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
        return NextResponse.json({ message: "Invalid product ID" }, { status: 400 });
      }
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
        return NextResponse.json({ message: "Invalid quantity" }, { status: 400 });
      }

      const product = await Product.findById(productId).select("stock inStock").lean();
      if (!product) {
        return NextResponse.json({ message: "Product not found" }, { status: 404 });
      }
      if (!product.inStock || product.stock < quantity) {
        return NextResponse.json(
          { message: `Only ${product.stock} unit(s) available in stock` },
          { status: 400 }
        );
      }

      const cartItem = user.cart.find(
        (c) => c.product.toString() === productId.toString()
      );
      if (cartItem) {
        cartItem.quantity = quantity;
      } else {
        user.cart.push({ product: new mongoose.Types.ObjectId(productId) as any, quantity });
      }
    }

    await user.save();

    return NextResponse.json({ message: "Cart updated", cart: user.cart });
  } catch (err) {
    console.error(err);
    return NextResponse.json({ message: "Server error" }, { status: 500 });
  }
}
