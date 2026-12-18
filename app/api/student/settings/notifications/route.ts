// PATCH /api/student/settings/notifications — the student's own bell preferences.
import { NextRequest, NextResponse } from "next/server";

import { fail, loadSelf, serverError } from "@/lib/settings-server";
import { studentNotificationPreferencesSchema } from "@/lib/settings-validation";

export async function PATCH(request: NextRequest) {
  try {
    const { user, response } = await loadSelf(request, "student");
    if (!user) return response;

    const parsed = studentNotificationPreferencesSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail("Invalid notification preferences.", 400);

    user.notificationPreferences = { ...user.notificationPreferences, ...parsed.data };
    await user.save();

    return NextResponse.json({ message: "Preferences saved.", notifications: parsed.data });
  } catch (error) {
    return serverError("Update student notification preferences error", error);
  }
}
