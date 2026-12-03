import { encryptPassword, verifyPassword } from "@/lib/bcrypt";
import { connectToDatabase } from "@/lib/connectDB";
import { User } from "@/models/User";
import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/jwtConfig";
import { updatePasswordSchema } from "@/lib/validations";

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

    const validatedData = updatePasswordSchema.safeParse({
      ...rawData,
      userId: auth.user.userId,
    });
    
    if (!validatedData.success) {
      return NextResponse.json(
        { message: validatedData.error.errors[0].message },
        { status: 400 }
      );
    }
    const { current, newPass } = validatedData.data;
    const userId = auth.user.userId;

    const user = await User.findById(userId);
    if (!user) {
      return NextResponse.json(
        { message: "Unauthorized" },
        { status: 401 }
      );
    }

    const match = await verifyPassword(current, user.password);
    if (!match) {
      return NextResponse.json(
        { message: "Current password is incorrect" },
        { status: 400 }
      );
    }

    user.password = await encryptPassword(newPass);
    await user.save();

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error("Password update error:", e);
    return NextResponse.json(
      { message: "Server error" },
      { status: 500 }
    );
  }
}
