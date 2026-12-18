import { type NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/connectDB";
import { Product } from "@/models/Product";
import { calculateDeliveryFee } from "@/lib/deliveryPricing";
import mongoose from "mongoose";

export async function POST(request: NextRequest) {
  try {
    const { email, reference, cart, formData } = await request.json();

    if (!email || !reference) {
      return NextResponse.json({ error: "Email and reference are required" }, { status: 400 });
    }

    if (!Array.isArray(cart) || cart.length === 0) {
      return NextResponse.json({ error: "Cart cannot be empty" }, { status: 400 });
    }

    const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY;

    if (!paystackSecretKey) {
      return NextResponse.json({ error: "Paystack secret key not configured" }, { status: 500 });
    }

    await connectToDatabase();

    let serverSubtotal = 0;
    for (const item of cart) {
      if (!item?._id || !mongoose.Types.ObjectId.isValid(item._id)) {
        return NextResponse.json({ error: "Invalid product in cart" }, { status: 400 });
      }
      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        return NextResponse.json({ error: "Invalid item quantity" }, { status: 400 });
      }
      const product = await Product.findById(item._id).select("price stock name").lean();
      if (!product) {
        return NextResponse.json({ error: "Product not found" }, { status: 404 });
      }
      if (product.stock < item.quantity) {
        return NextResponse.json({ error: `Insufficient stock for ${product.name}` }, { status: 400 });
      }
      serverSubtotal += product.price * item.quantity;
    }

    const { fee: deliveryFee } = calculateDeliveryFee({
      region: formData?.region,
      deliveryZone: formData?.deliveryZone,
      city: formData?.city,
      address: formData?.address,
      hasItems: true,
    });

    const serverTotal = serverSubtotal + deliveryFee;

    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        amount: Math.round(serverTotal * 100), // Paystack uses pesewas/kobo
        reference,
        
        metadata: {
          order_id: reference,
        },
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("[v0] Paystack error:", data);
      return NextResponse.json({ error: data.message || "Failed to initialize payment" }, { status: response.status });
    }

    return NextResponse.json({
      authorization_url: data.data.authorization_url,
      access_code: data.data.access_code,
      reference: data.data.reference,
    });
  } catch (error) {
    console.error("[v0] Payment initialization error:", error);
    return NextResponse.json({ error: "Failed to initialize payment" }, { status: 500 });
  }
}
