import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/connectDB";
import { User } from "@/models/User";
import { Order } from "@/models/Order";
import { encryptPassword } from "@/lib/bcrypt";
import { signToken } from "@/lib/jwtConfig";
import { setAuthCookie } from "@/lib/setAuthCookie";

export async function POST(req: NextRequest) {
  try {
    await connectToDatabase();
    const data = await req.json();

    const { email, name, phone, password, orderId } = data;

    if (!email || !password || typeof password !== "string" || password.length < 6) {
      return NextResponse.json({ error: "Valid email and password (min 6 characters) are required" }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check if user already exists
    let user = await User.findOne({ email: normalizedEmail });
    
    if (user) {
      return NextResponse.json({ error: "An account with this email already exists" }, { status: 400 });
    }

    // Hash password
    const hashedPassword = await encryptPassword(password);

    // Create user
    user = await User.create({
      name: name || "Customer",
      email: normalizedEmail,
      phone: phone || undefined,
      password: hashedPassword,
    });

    // Update the order to link to the new user only if it belongs to this email and is unlinked
    if (orderId) {
      await Order.findOneAndUpdate(
        { _id: orderId, "customer.email": normalizedEmail, user: { $exists: false } },
        { user: user._id }
      );
    }

    // Log them in
    const token = await signToken(user);
    return setAuthCookie(token);

  } catch (error: any) {
    console.error("Guest conversion error:", error);
    return NextResponse.json({ error: "Failed to create account" }, { status: 500 });
  }
}
