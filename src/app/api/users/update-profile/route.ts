import { uploadBufferToCloudinary } from "@/lib/cloudinary";
import { connectToDatabase } from "@/lib/connectDB";
import { User } from "@/models/User";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/jwtConfig";
import { updateProfileSchema } from "@/lib/validations";

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (auth.error) return auth.error;

    await connectToDatabase();

    const form = await req.formData();
    const rawData = Object.fromEntries(form.entries());
    const validatedData = updateProfileSchema.safeParse({
      ...rawData,
      userId: auth.user.userId,
    });

    if (!validatedData.success) {
      return NextResponse.json(
        { message: validatedData.error.errors[0].message },
        { status: 400 }
      );
    }

    if (rawData.userId && rawData.userId !== auth.user.userId) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const { name, email, phone } = validatedData.data;
    const userId = auth.user.userId;
    const file = form.get("profile") as File | null;

    const user = await User.findById(userId);

    if (!user) {
      return NextResponse.json(
        { message: "User not found" },
        { status: 404 }
      );
    }

    // Update text fields (password changes must go through /api/users/update-password)
    if (name) user.name = name;
    if (email) user.email = email;
    if (phone !== null && phone !== undefined) user.phone = phone;

    // Handle optional image update
    if (file && file.size > 0) {
      if (!file.type.startsWith("image/")) {
        return NextResponse.json({ message: "Only image files are allowed" }, { status: 400 });
      }
      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json({ message: "Image size must be 5MB or less" }, { status: 400 });
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const result = await uploadBufferToCloudinary(buffer, userId, "profiles");
      user.profile = result.secure_url;
    }

    await user.save();

    const safeUser = user.toObject();
    delete safeUser.password;

    return NextResponse.json(
      { message: "User updated", user: safeUser },
      { status: 200 }
    );

  } catch (err) {
    console.error("Update error:", err);
    return NextResponse.json(
      { message: "Server error" },
      { status: 500 }
    );
  }
}
