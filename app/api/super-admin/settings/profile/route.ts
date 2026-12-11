// PATCH /api/super-admin/settings/profile — update own name, email and phone.
// Changing the email (the sign-in name) also requires the current password.
import { NextRequest, NextResponse } from "next/server";

import { fail, loadSuperAdmin, serverError } from "@/lib/settings-server";
import { profileSchema } from "@/lib/settings-validation";
import { PasswordResetOtp } from "@/models/PasswordResetOtp";
import { User } from "@/models/User";

export async function PATCH(request: NextRequest) {
  try {
    const { user, response } = await loadSuperAdmin(request, { withPassword: true });
    if (!user) return response;

    const parsed = profileSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(issue?.message ?? "Invalid request.", 400, String(issue?.path[0] ?? ""));
    }

    const { fullName, email, phone, currentPassword } = parsed.data;
    const previousEmail = user.email;

    if (email !== previousEmail) {
      if (!currentPassword) {
        return fail("Enter your current password to change your email.", 400, "currentPassword");
      }
      if (!(await user.comparePassword(currentPassword))) {
        return fail("Current password is incorrect.", 400, "currentPassword");
      }
      if (await User.exists({ email, _id: { $ne: user._id } })) {
        return fail("Another account already uses this email.", 409, "email");
      }
    }

    user.fullName = fullName;
    user.email = email;
    user.phone = phone || undefined;
    await user.save();

    if (email !== previousEmail) {
      // Pending password-reset codes are keyed by email; drop them.
      await PasswordResetOtp.deleteMany({ email: { $in: [previousEmail, email] } });
    }

    return NextResponse.json({
      message: "Profile updated.",
      profile: { fullName: user.fullName, email: user.email, phone: user.phone ?? "" },
    });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      return fail("Another account already uses this email.", 409, "email");
    }
    return serverError("Update profile error", error);
  }
}
