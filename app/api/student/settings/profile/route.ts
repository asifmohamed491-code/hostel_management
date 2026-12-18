// PATCH /api/student/settings/profile — a student may only update their own
// phone number; name, email and register number are managed by the hostel office.
import { NextRequest, NextResponse } from "next/server";

import { fail, loadSelf, serverError } from "@/lib/settings-server";
import { studentContactSchema } from "@/lib/settings-validation";

export async function PATCH(request: NextRequest) {
  try {
    const { user, response } = await loadSelf(request, "student");
    if (!user) return response;

    const parsed = studentContactSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(issue?.message ?? "Invalid request.", 400, String(issue?.path[0] ?? ""));
    }

    user.phone = parsed.data.phone || undefined;
    await user.save();
    return NextResponse.json({ message: "Phone number updated.", phone: user.phone ?? "" });
  } catch (error) {
    return serverError("Update student contact error", error);
  }
}
