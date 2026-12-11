// POST /api/super-admin/settings/password — change own password. Hashing is
// done by the existing pre-save hook in models/User.ts.
import { NextRequest, NextResponse } from "next/server";

import { fail, loadSuperAdmin, serverError } from "@/lib/settings-server";
import { changePasswordSchema } from "@/lib/settings-validation";
import { PasswordResetOtp } from "@/models/PasswordResetOtp";

export async function POST(request: NextRequest) {
  try {
    const { user, response } = await loadSuperAdmin(request, { withPassword: true });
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
}
