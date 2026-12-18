// PATCH /api/warden/settings/notifications — the Warden's own bell preferences.
import { NextRequest, NextResponse } from "next/server";

import { fail, loadSelf, serverError } from "@/lib/settings-server";
import { wardenNotificationPreferencesSchema } from "@/lib/settings-validation";

export async function PATCH(request: NextRequest) {
  try {
    const { user, response } = await loadSelf(request, "warden");
    if (!user) return response;

    const parsed = wardenNotificationPreferencesSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail("Invalid notification preferences.", 400);

    user.notificationPreferences = { ...user.notificationPreferences, ...parsed.data };
    await user.save();

    return NextResponse.json({ message: "Preferences saved.", notifications: parsed.data });
  } catch (error) {
    return serverError("Update warden notification preferences error", error);
  }
}
