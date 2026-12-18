// Server helpers for the Settings APIs (/api/super-admin/settings and
// /api/warden/settings). Every handler acts only on the signed-in account: the
// user id comes from the JWT, never from the request.
import { NextRequest, NextResponse } from "next/server";

import { getAuthPayload } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { changePasswordSchema, profileSchema } from "@/lib/settings-validation";
import { PasswordResetOtp } from "@/models/PasswordResetOtp";
import { User, type UserRole } from "@/models/User";

export function fail(message: string, status: number, field?: string) {
  return NextResponse.json({ message, ...(field ? { field } : {}) }, { status });
}

const ROLE_ONLY: Record<UserRole, string> = {
  super_admin: "Super Admin access only.",
  warden: "Warden access only.",
  student: "Student access only.",
};

/** The signed-in user's document when they have `role`, or the error response to return. */
export async function loadSelf(request: NextRequest, role: UserRole, { withPassword = false } = {}) {
  const payload = getAuthPayload(request);
  if (!payload) return { response: fail("Not authenticated.", 401) };
  if (payload.role !== role) return { response: fail(ROLE_ONLY[role], 403) };

  await connectToDatabase();
  const query = User.findById(payload.userId);
  const user = await (withPassword ? query.select("+password") : query);

  if (!user) return { response: fail("Not authenticated.", 401) };
  // The database role wins over an older token.
  if (user.role !== role) return { response: fail(ROLE_ONLY[role], 403) };
  return { user };
}

export const loadSuperAdmin = (request: NextRequest, options?: { withPassword?: boolean }) =>
  loadSelf(request, "super_admin", options);

export function serverError(context: string, error: unknown) {
  console.error(`${context}:`, error);
  return fail("Something went wrong. Please try again.", 500);
}

/** PATCH .../settings/profile — own name, email and phone. A new email needs the current password. */
export function profileHandler(role: UserRole) {
  return async function PATCH(request: NextRequest) {
    try {
      const { user, response } = await loadSelf(request, role, { withPassword: true });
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
  };
}

/** POST .../settings/password — change own password (hashed by the User pre-save hook). */
export function passwordHandler(role: UserRole) {
  return async function POST(request: NextRequest) {
    try {
      const { user, response } = await loadSelf(request, role, { withPassword: true });
      if (!user) return response;

      const parsed = changePasswordSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return fail(issue?.message ?? "Invalid request.", 400, String(issue?.path[0] ?? ""));
      }

      if (!(await user.comparePassword(parsed.data.currentPassword))) {
        return fail("Current password is incorrect.", 400, "currentPassword");
      }

      user.password = parsed.data.newPassword;
      await user.save();
      await PasswordResetOtp.deleteMany({ email: user.email });

      return NextResponse.json({ message: "Password changed." });
    } catch (error) {
      return serverError("Change password error", error);
    }
  };
}
