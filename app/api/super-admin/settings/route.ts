// GET /api/super-admin/settings — own profile and notification preferences.
import { NextRequest, NextResponse } from "next/server";

import { toNotificationPreferences } from "@/lib/notification-preferences";
import { loadSuperAdmin, serverError } from "@/lib/settings-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { user, response } = await loadSuperAdmin(request);
    if (!user) return response;

    return NextResponse.json({
      profile: { fullName: user.fullName, email: user.email, phone: user.phone ?? "" },
      notifications: toNotificationPreferences(user.notificationPreferences),
    });
  } catch (error) {
    return serverError("Load settings error", error);
  }
}
