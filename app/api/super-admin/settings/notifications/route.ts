// PATCH /api/super-admin/settings/notifications — own bell preferences.
import { NextRequest, NextResponse } from "next/server";

import { fail, loadSuperAdmin, serverError } from "@/lib/settings-server";
import { notificationPreferencesSchema } from "@/lib/settings-validation";

export async function PATCH(request: NextRequest) {
  try {
    const { user, response } = await loadSuperAdmin(request);
    if (!user) return response;

    const parsed = notificationPreferencesSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail("Invalid notification preferences.", 400);

    user.notificationPreferences = parsed.data;
    await user.save();

    return NextResponse.json({ message: "Preferences saved.", notifications: parsed.data });
  } catch (error) {
    return serverError("Update notification preferences error", error);
  }
}
