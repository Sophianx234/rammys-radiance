export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { Order } from "@/models/Order";
import { User } from "@/models/User";
import { connectToDatabase } from "@/lib/connectDB";
import "@/models/Product";
import { Product } from "@/models/Product";
import * as React from "react";
import { render } from "@react-email/render";
import OrderConfirmationEmail from "@/components/mail/order-confirmation";
import { sendMail } from "@/lib/mail";
import { getTokenFromRequest, requireAuth } from "@/lib/jwtConfig";
import { escapeRegExp } from "@/lib/utils";
import { calculateDeliveryFee } from "@/lib/deliveryPricing";
import mongoose from "mongoose";
import { z } from "zod";

const orderFormSchema = z.object({
  fullName: z.string().min(2, "Full name is required").max(100),
  email: z.string().email("Valid email is required"),
  phone: z.string().min(7, "Phone number is required").max(30),
  address: z.string().min(3, "Delivery address is required").max(300),
  city: z.string().min(2, "City is required").max(100),
  region: z.string().min(2, "Region is required").max(100),
  deliveryZone: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
});

export async function POST(req: NextRequest) {
  try {
    await connectToDatabase();
    const data = await req.json();

    if (!data.reference) {
      return NextResponse.json({ success: false, error: "Payment reference is required." }, { status: 400 });
    }

    // Prevent payment reference replay
    const existingOrder = await Order.findOne({ paymentReference: data.reference });
    if (existingOrder) {
      return NextResponse.json({ success: false, error: "Order already processed for this payment reference." }, { status: 409 });
    }

    if (!Array.isArray(data.cart) || data.cart.length === 0) {
      return NextResponse.json({ success: false, error: "Cart cannot be empty." }, { status: 400 });
    }

    const parsedForm = orderFormSchema.safeParse(data.formData);
    if (!parsedForm.success) {
      return NextResponse.json(
        { success: false, error: parsedForm.error.errors[0].message },
        { status: 400 }
      );
    }

    // Deduplicate cart items by product ID to prevent split-quantity bypasses
    const cartMap = new Map<string, number>();
    for (const item of data.cart) {
      if (!item?._id || !mongoose.Types.ObjectId.isValid(item._id)) {
        return NextResponse.json({ success: false, error: "Invalid product ID in cart." }, { status: 400 });
      }
      if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) {
        return NextResponse.json({ success: false, error: "Invalid item quantity." }, { status: 400 });
      }
      const idStr = item._id.toString();
      cartMap.set(idStr, (cartMap.get(idStr) || 0) + item.quantity);
    }
    const normalizedCart = Array.from(cartMap.entries()).map(([_id, quantity]) => ({ _id, quantity }));

    // 1. Verify Payment with Paystack
    const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!paystackSecretKey) {
      return NextResponse.json({ success: false, error: "Payment configuration error." }, { status: 500 });
    }
    const verifyResponse = await fetch(`https://api.paystack.co/transaction/verify/${data.reference}`, {
      headers: { Authorization: `Bearer ${paystackSecretKey}` },
    });
    const verifyData = await verifyResponse.json();

    if (!verifyResponse.ok || !verifyData.status || verifyData.data.status !== "success") {
      return NextResponse.json({ success: false, error: "Payment verification failed." }, { status: 400 });
    }

    const amountPaid = verifyData.data.amount / 100;

    // 2. Calculate true total from database
    let calculatedTotal = 0;
    const orderItems = [];

    // Validate stock and calculate total BEFORE creating the order
    for (const item of normalizedCart) {
      const product = await Product.findById(item._id);

      if (!product) {
        return NextResponse.json(
          { success: false, error: `Product not found: ${item._id}` },
          { status: 400 }
        );
      }

      if (product.stock < item.quantity) {
        return NextResponse.json(
          { 
            success: false, 
            error: `Insufficient stock for ${product.name}. Only ${product.stock} left.` 
          },
          { status: 400 }
        );
      }
      
      calculatedTotal += product.price * item.quantity;
      
      orderItems.push({
        product: product._id,
        quantity: item.quantity,
        price: product.price, // Trust the database price!
      });
    }

    const { fee: deliveryFee, zoneLabel } = calculateDeliveryFee({
      region: data.formData?.region,
      deliveryZone: data.formData?.deliveryZone,
      city: data.formData?.city,
      address: data.formData?.address,
      hasItems: orderItems.length > 0,
    });
    calculatedTotal += deliveryFee;

    // 3. Verify that the paid amount matches the calculated total
    if (Math.abs(amountPaid - calculatedTotal) > 0.01) {
       return NextResponse.json(
         { success: false, error: `Payment amount (GHS ${amountPaid}) does not match order total (GHS ${calculatedTotal}).` }, 
         { status: 400 }
       );
    }

    // 4. Atomic stock deduction with rollback on race condition
    const deductedItems: { _id: string; quantity: number }[] = [];
    for (const item of normalizedCart) {
      const updatedProd = await Product.findOneAndUpdate(
        { _id: item._id, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } },
        { new: true }
      );
      if (!updatedProd) {
        // Roll back previously deducted items in this request
        for (const prev of deductedItems) {
          await Product.findByIdAndUpdate(prev._id, {
            $inc: { stock: prev.quantity },
            $set: { inStock: true },
          });
        }
        return NextResponse.json(
          { success: false, error: "One or more items went out of stock during checkout." },
          { status: 409 }
        );
      }
      deductedItems.push(item);
      if (updatedProd.stock <= 0) {
        await Product.findByIdAndUpdate(item._id, { $set: { inStock: false } });
      }
    }

    // Derive authenticated user from JWT cookie (never trust client-supplied userId)
    const decodedToken = await getTokenFromRequest(req);
    const authenticatedUserId = decodedToken?.userId || undefined;

    // 5. Create the order after successful stock deduction
    const newOrder = await Order.create({
      user: authenticatedUserId,
      customer: {
        name: data.formData.fullName,
        email: data.formData.email.toLowerCase(),
        phone: data.formData.phone,
      },

      deliveryAddress: {
        address: data.formData.address,
        city: data.formData.city,
        region: data.formData.region,
        zone: zoneLabel || data.formData.deliveryZone || undefined,
        lat: data.formData.lat,
        lng: data.formData.lng,
      },
      deliveryFee,

      items: orderItems,

      totalAmount: calculatedTotal,
      paymentStatus: "paid",
      paymentReference: data.reference,
      orderStatus: "processing",
    });

    // Clear cart and update user profile info
    if (authenticatedUserId) {
      await User.findByIdAndUpdate(authenticatedUserId, { 
        cart: [],
        phone: data.formData.phone,
        name: data.formData.fullName,
      });
    }

    const recipientEmail = data.formData.email;
    const recipientName = data.formData.fullName || "Customer";

    if (recipientEmail) {
      await sendMail({
        to: recipientEmail,
        subject: "Your Order Has Been Confirmed – Rammy’s Closet",
        html: await render(
          React.createElement(OrderConfirmationEmail, {
            name: recipientName,
            orderId: newOrder._id.toString(),
            items: await Promise.all(
              newOrder.items.map(async (item: any) => {
                const product = await Product.findById(item.product);
                return {
                  name: product?.name || "Unknown Product",
                  quantity: item.quantity,
                  price: item.price,
                };
              })
            ),
            totalAmount: newOrder.totalAmount,
            address: `${newOrder.deliveryAddress.address}, ${newOrder.deliveryAddress.city}, ${newOrder.deliveryAddress.region}`,
          })
        ),
      });
    }
    return NextResponse.json({ success: true, order: newOrder });

  } catch (error: any) {
    console.error("Order creation error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}



export async function GET(req: NextRequest) {
  const auth = await requireAuth(req, ["admin", "manager", "dispatch"]);
  if (auth.error) return auth.error;

  try {
    await connectToDatabase();

    const { searchParams } = new URL(req.url);

    const page = Number(searchParams.get("page")) || 1;
    const limit = Number(searchParams.get("limit")) || 20;
    const search = searchParams.get("search") || "";

    const query: any = {};

    // Search by order ID, phone, reference
    if (search) {
      const safeSearch = escapeRegExp(search);
      query.$or = [
        { paymentReference: { $regex: safeSearch, $options: "i" } },
        { "customer.phone": { $regex: safeSearch, $options: "i" } },
        { "customer.name": { $regex: safeSearch, $options: "i" } },
        { "customer.email": { $regex: safeSearch, $options: "i" } },
      ];
    }

    const orders = await Order.find(query)
      .populate("user",'-password')
      .populate("items.product")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
      console.log('orderxxx',orders);

    const totalOrders = await Order.countDocuments(query);

    return NextResponse.json({
      success: true,
      orders,
      pagination: {
        total: totalOrders,
        page,
        totalPages: Math.ceil(totalOrders / limit),
      },
    });
  } catch (error: any) {
    console.error("Fetch orders error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}


