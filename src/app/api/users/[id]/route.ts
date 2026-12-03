// app/api/admin/users/[id]/route.ts
import { NextRequest, NextResponse } from "next/server";
import { User } from "@/models/User";
import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/connectDB";
import { requireAuth } from "@/lib/jwtConfig";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req, ["admin"]);
  if (auth.error) return auth.error;

  await connectToDatabase();

  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

  const body = await req.json();
  const allowedFields: Record<string, any> = {};
  if (typeof body.name === "string") allowedFields.name = body.name.trim();
  if (typeof body.email === "string") allowedFields.email = body.email.trim().toLowerCase();
  if (typeof body.phone === "string") allowedFields.phone = body.phone.trim();
  if (typeof body.isSuspended === "boolean") allowedFields.isSuspended = body.isSuspended;
  if (typeof body.role === "string") {
    const validRoles = ["admin", "manager", "dispatch", "dispatcher", "user", "customer"];
    if (!validRoles.includes(body.role)) {
      return NextResponse.json({ error: "Invalid role specified" }, { status: 400 });
    }
    allowedFields.role = body.role;
  }

  try {
    const updatedUser = await User.findByIdAndUpdate(id, { $set: allowedFields }, { new: true })
      .select("-password")
      .lean();
    return NextResponse.json({ user: updatedUser });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to update user" }, { status: 500 });
  }
}


export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth(req, ["admin"]);
  if (auth.error) return auth.error;

  await connectToDatabase();

  const { id } = await params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid user ID" }, { status: 400 });
  }

  if (auth.user.userId === id) {
    return NextResponse.json({ error: "You cannot delete your own account" }, { status: 400 });
  }

  try {
    await User.findByIdAndDelete(id);
    return NextResponse.json({ message: "User deleted successfully" });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to delete user" }, { status: 500 });
  }
}