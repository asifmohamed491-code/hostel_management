// GET /api/student/settings — the signed-in student's own details, bell
// preferences, attendance device (passkey) status and the hostel's
// attendance rules, so the Settings page can show everything in one load.
import { NextRequest, NextResponse } from "next/server";

import { getHostelGeofence } from "@/lib/constants/geofence";
import { getAttendanceSettings } from "@/lib/hostel-settings";
import { toNotificationPreferences } from "@/lib/notification-preferences";
import { getMyPasskeyStatus } from "@/lib/passkey/service";
import { loadSelf, serverError } from "@/lib/settings-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { user, response } = await loadSelf(request, "student");
    if (!user) return response;

    const geofence = getHostelGeofence();
    const [attendance, passkey] = await Promise.all([
      getAttendanceSettings(),
      getMyPasskeyStatus(user._id.toString()),
    ]);
    const text = (value?: string | null) => value?.trim() || null;

    return NextResponse.json({
      profile: {
        fullName: user.fullName,
        email: user.email,
        phone: user.phone ?? "",
        registerNumber: text(user.registerNumber),
        department: text(user.department),
        year: text(user.year),
        hostelBlock: text(user.hostelBlock),
        roomNumber: text(user.roomNumber),
        memberSince: user.get("createdAt") ?? null,
      },
      notifications: toNotificationPreferences(user.notificationPreferences, "student"),
      passkey,
      attendance: {
        ...attendance,
        radiusMeters: geofence.radiusMeters > 0 ? geofence.radiusMeters : null,
      },
    });
  } catch (error) {
    return serverError("Load student settings error", error);
  }
}
