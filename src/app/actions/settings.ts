"use server";

import { connectToDatabase } from "@/lib/connectDB";
import { User } from "@/models/User";
import { encryptPassword, verifyPassword } from "@/lib/bcrypt";
import { uploadBufferToCloudinary } from "@/lib/cloudinary";
import { logActivity } from "@/lib/logger";
import { getUserId } from "./auth";

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

export async function updateProfileAction(form: FormData) {
  try {
    const sessionUserId = await getUserId();
    if (!sessionUserId) {
      return { success: false, message: "Unauthorized" };
    }

    await connectToDatabase();

    const rawData = Object.fromEntries(form.entries());
    if (rawData.userId && rawData.userId !== sessionUserId) {
      return { success: false, message: "Forbidden" };
    }

    const { updateProfileSchema } = await import("@/lib/validations");
    const validatedData = updateProfileSchema.safeParse({
      ...rawData,
      userId: sessionUserId,
    });
    if (!validatedData.success) { return { success: false, message: validatedData.error.errors[0].message }; }
    const { name } = validatedData.data;
    const userId = sessionUserId;
    const file = form.get("profile") as File | null;

    const user = await User.findById(userId);

    if (!user) {
      return { success: false, message: "User not found" };
    }

    if (name) user.name = name;

    if (file && file.size > 0) {
      if (!file.type.startsWith("image/")) {
        return { success: false, message: "Only image files are allowed" };
      }
      if (file.size > MAX_FILE_SIZE) {
        return { success: false, message: "Image size must be 5MB or less" };
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const result = await uploadBufferToCloudinary(buffer, userId, "profiles");
      user.profile = result.secure_url;
    }

    await user.save();
    
    await logActivity("Update Profile", `Updated profile information for user: ${user.email}`, userId);
    
    // Return safe user object
    const safeUser = user.toObject();
    delete safeUser.password;
    safeUser._id = safeUser._id.toString();

    return { success: true, message: "Profile updated successfully", user: safeUser };
  } catch (err: any) {
    return { success: false, message: err.message || "Server error" };
  }
}

export async function updateEmailAction(form: FormData) {
  try {
    const sessionUserId = await getUserId();
    if (!sessionUserId) {
      return { success: false, message: "Unauthorized" };
    }

    await connectToDatabase();

    const providedUserId = form.get("userId") as string | null;
    if (providedUserId && providedUserId !== sessionUserId) {
      return { success: false, message: "Forbidden" };
    }
    const email = form.get("email") as string | null;

    if (!email) {
      return { success: false, message: "Email is required" };
    }

    const user = await User.findById(sessionUserId);
    if (!user) {
      return { success: false, message: "Unauthorized" };
    }

    const oldEmail = user.email;
    user.email = email;
    await user.save();
    
    await logActivity("Update Email", `Updated email from ${oldEmail} to ${email}`, sessionUserId);

    // Return safe user object
    const safeUser = user.toObject();
    delete safeUser.password;
    safeUser._id = safeUser._id.toString();

    return { success: true, message: "Email updated successfully", user: safeUser };
  } catch (err: any) {
    return { success: false, message: err.message || "Server error" };
  }
}

export async function updatePasswordAction(form: FormData) {
  try {
    const sessionUserId = await getUserId();
    if (!sessionUserId) {
      return { success: false, message: "Unauthorized" };
    }

    await connectToDatabase();

    const providedUserId = form.get("userId") as string | null;
    if (providedUserId && providedUserId !== sessionUserId) {
      return { success: false, message: "Forbidden" };
    }
    const current = form.get("current") as string | null;
    const newPass = form.get("newPass") as string | null;

    if (!current || !newPass) {
      return { success: false, message: "All fields are required" };
    }

    const user = await User.findById(sessionUserId);
    if (!user) {
      return { success: false, message: "Unauthorized" };
    }

    const match = await verifyPassword(current, user.password);
    if (!match) {
      return { success: false, message: "Current password is incorrect" };
    }

    user.password = await encryptPassword(newPass);
    await user.save();
    
    await logActivity("Update Password", `Updated password for user: ${user.email}`, sessionUserId);

    return { success: true, message: "Password updated successfully" };
  } catch (err: any) {
    return { success: false, message: err.message || "Server error" };
  }
}
