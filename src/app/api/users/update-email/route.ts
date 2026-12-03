import { connectToDatabase } from "@/lib/connectDB";
import { User } from "@/models/User";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/jwtConfig";
import { updateEmailSchema } from "@/lib/validations";

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (auth.error) return auth.error;

    await connectToDatabase();

    const form = await req.formData();
    const rawData = Object.fromEntries(form.entries());

    if (rawData.userId && rawData.userId !== auth.user.userId) {
      return NextResponse.json({ message: "Forbidden" }, { status: 403 });
    }

    const validatedData = updateEmailSchema.safeParse({
      ...rawData,
      userId: auth.user.userId,
    });
    
    if (!validatedData.success) {
      return NextResponse.json(
        { message: validatedData.error.errors[0].message },
        { status: 400 }
      );
    }
    const { email } = validatedData.data;
    const userId = auth.user.userId;

    // Fetch user
    const user = await User.findById(userId);
    if (!user) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    // Update email
    user.email = email;
    await user.save();

    const safeUser = user.toObject();
    delete safeUser.password;

    return NextResponse.json(
        { message: "Email updated successfully", user: safeUser },
        { status: 200 }
    );

  } catch (e) {
    console.error("Email update error:", e);
    return NextResponse.json(
      { message: "Server error" },
      { status: 500 }
    );
  }
}
