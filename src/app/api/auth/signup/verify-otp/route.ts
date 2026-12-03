import { connectToDatabase } from "@/lib/connectDB";
import { Otp } from "@/models/Otp";
import { NextRequest, NextResponse } from "next/server";
import { loginRateLimit } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  const ip = req.ip || req.headers.get("x-forwarded-for") || "127.0.0.1";
  try {
    const { success } = await loginRateLimit.limit(`signup-verify-otp:${ip}`);
    if (!success) {
      return NextResponse.json({ message: "Too many verification attempts. Please try again later." }, { status: 429 });
    }
  } catch (err) {
    console.error("Rate limiter failed, continuing:", err);
  }
  await connectToDatabase();
  try {
    const { email, otp } = await req.json();
    if (!email || !otp) {
      return NextResponse.json({ message: "Email and OTP are required" }, { status: 400 });
    }

    const existingOtp = await Otp.findOne({ email, otp });
    if (!existingOtp) {
      return NextResponse.json({ message: "Invalid or expired verification code" }, { status: 400 });
    }

    // Do not delete OTP here yet; delete it in the final signup step.
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Error verifying OTP:", err);
    return NextResponse.json({ message: "Internal server error" }, { status: 500 });
  }
}
