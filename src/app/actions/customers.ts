"use server";
import { connectToDatabase } from "@/lib/connectDB";
import { User } from "@/models/User";
import { Order } from "@/models/Order";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireDispatchOrHigher } from "./auth";
import { logActivity } from "@/lib/logger";
import mongoose from "mongoose";

const ALLOWED_ROLES = ["admin", "manager", "dispatch", "dispatcher", "user", "customer"];

export async function updateCustomerRoleAction(userId: string, newRole: string) {
  try {
    await requireAdmin();
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return { success: false, error: "Invalid user ID." };
    }
    if (!ALLOWED_ROLES.includes(newRole)) {
      return { success: false, error: "Invalid role specified." };
    }
    await connectToDatabase();
    await User.findByIdAndUpdate(userId, { role: newRole });
    await logActivity("UPDATE_ROLE", `Updated role of user ${userId} to ${newRole}`, userId);
    revalidatePath("/admin/customers");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

import { Redis } from "@upstash/redis";

// Graceful redis init
let redis: Redis | null = null;
try {
  redis = Redis.fromEnv();
} catch (e) {
  console.warn("Redis not configured in environment");
}

export async function toggleSuspendCustomerAction(userId: string, currentSuspendedStatus: boolean) {
  try {
    await requireAdmin();
    await connectToDatabase();
    const newStatus = !currentSuspendedStatus;
    await User.findByIdAndUpdate(userId, { isSuspended: newStatus });
    
    if (redis) {
      if (newStatus) {
        await redis.sadd("suspended_users", userId);
      } else {
        await redis.srem("suspended_users", userId);
      }
    }

    await logActivity(newStatus ? "SUSPEND_USER" : "UNSUSPEND_USER", `${newStatus ? 'Suspended' : 'Unsuspended'} user ${userId}`, userId);
    revalidatePath("/admin/customers");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function fetchCustomerOrdersAction(userId: string) {
  try {
    await requireDispatchOrHigher();
    await connectToDatabase();
    const orders = await Order.find({ user: userId }).sort({ createdAt: -1 }).lean();
    return {
      success: true,
      orders: orders.map((o: any) => ({
        ...o,
        _id: o._id.toString(),
        createdAt: o.createdAt.toISOString()
      }))
    };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

export async function adminChangePasswordAction(userId: string, newPassword: string) {
  try {
    await requireAdmin();
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return { success: false, error: "Invalid user ID." };
    }
    if (!newPassword || newPassword.length < 8) {
      return { success: false, error: "Password must be at least 8 characters." };
    }
    await connectToDatabase();
    const { encryptPassword } = await import("@/lib/bcrypt");
    const hashedPassword = await encryptPassword(newPassword);
    
    await User.findByIdAndUpdate(userId, { password: hashedPassword });
    await logActivity("RESET_PASSWORD", `Manually reset password for user ${userId}`, userId);
    revalidatePath("/admin/customers");
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}
