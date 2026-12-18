"use server";
import { connectToDatabase } from "@/lib/connectDB";
import { Order } from "@/models/Order";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireDispatchOrHigher } from "./auth";
import { logActivity } from "@/lib/logger";
import { orderStatusSchema } from "@/lib/validations";
import mongoose from "mongoose";

export async function updateOrderStatusAction(paymentReference: string, newStatus: string) {
  try {
    await requireDispatchOrHigher();
    const parsed = orderStatusSchema.safeParse({ status: newStatus });
    if (!parsed.success) {
      return { success: false, error: "Invalid order status." };
    }
    await connectToDatabase();
    await Order.findOneAndUpdate({ paymentReference }, { orderStatus: parsed.data.status });
    await logActivity("UPDATE_ORDER_STATUS", `Updated order ${paymentReference} status to ${parsed.data.status}`, paymentReference);
    revalidatePath("/admin/orders");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function deleteOrderAction(orderId: string) {
  try {
    await requireAdmin();
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return { success: false, error: "Invalid order ID." };
    }
    await connectToDatabase();
    await Order.findByIdAndDelete(orderId);
    await logActivity("DELETE_ORDER", `Deleted order ${orderId}`, orderId);
    revalidatePath("/admin/orders");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function batchUpdateOrderStatusAction(paymentReferences: string[], newStatus: string) {
  try {
    await requireDispatchOrHigher();
    const parsed = orderStatusSchema.safeParse({ status: newStatus });
    if (!parsed.success) {
      return { success: false, error: "Invalid order status." };
    }
    if (!Array.isArray(paymentReferences) || paymentReferences.length === 0) {
      return { success: false, error: "No orders selected." };
    }
    await connectToDatabase();
    await Order.updateMany(
      { paymentReference: { $in: paymentReferences } },
      { orderStatus: parsed.data.status }
    );
    await logActivity("BATCH_UPDATE_ORDER_STATUS", `Updated ${paymentReferences.length} orders to ${parsed.data.status}`);
    revalidatePath("/admin/orders");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}
