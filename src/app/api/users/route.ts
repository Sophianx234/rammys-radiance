export const dynamic = "force-dynamic";
// app/api/users/route.ts
import { NextRequest, NextResponse } from "next/server";
import { Order } from "@/models/Order";
import { connectToDatabase } from "@/lib/connectDB";
import { requireAuth } from "@/lib/jwtConfig";

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req);
  if (auth.error) return auth.error;

  await connectToDatabase();

  const userId = req.nextUrl.searchParams.get("userId");
  if (!userId) return NextResponse.json({ error: "Missing userId" }, { status: 400 });

  if (auth.user.userId !== userId && !["admin", "manager", "dispatch"].includes(auth.user.normalizedRole)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const orders = await Order.find({ user: userId }).sort({ createdAt: -1 }).lean();
    return NextResponse.json({ orders });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 });
  }
}
