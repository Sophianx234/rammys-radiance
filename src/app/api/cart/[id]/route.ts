import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/connectDB";
import { User } from "@/models/User";
import { requireAuth } from "@/lib/jwtConfig";
import mongoose from "mongoose";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if (auth.error) return auth.error;

  await connectToDatabase();

  try {
    const userId = auth.user.userId;
    const { id: productId } = await params;

    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return NextResponse.json({ error: "Invalid product ID" }, { status: 400 });
    }

    // Remove product from user's cart
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      {
        $pull: { cart: { product: productId } },
      },
      { new: true }
    ).populate("cart.product");

    return NextResponse.json({
      message: "Item removed successfully",
      cart: updatedUser?.cart,
    });
  } catch (error) {
    console.error("Delete cart item error:", error);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
