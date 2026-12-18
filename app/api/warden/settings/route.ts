// GET /api/warden/settings — the Warden's profile, bell preferences, the
// hostel attendance rules they can change, and the read-only geofence.
import { NextRequest, NextResponse } from "next/server";

import { getHostelGeofence } from "@/lib/constants/geofence";
import { getAttendanceSettings } from "@/lib/hostel-settings";
import { toNotificationPreferences } from "@/lib/notification-preferences";
import { loadSelf, serverError } from "@/lib/settings-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { user, response } = await loadSelf(request, "warden");
    if (!user) return response;

    const geofence = getHostelGeofence();
    return NextResponse.json({
      profile: { fullName: user.fullName, email: user.email, phone: user.phone ?? "" },
      notifications: toNotificationPreferences(user.notificationPreferences, "warden"),
      attendance: await getAttendanceSettings(),
      hostel: {
        block: user.hostelBlock?.trim() || null,
        geofence: geofence.radiusMeters > 0
          ? { radiusMeters: geofence.radiusMeters, maxAccuracyMeters: geofence.maxAccuracyMeters }
          : null,
      },
    });
  } catch (error) {
    return serverError("Load warden settings error", error);
  }
}
