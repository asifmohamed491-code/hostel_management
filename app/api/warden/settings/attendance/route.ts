// PATCH /api/warden/settings/attendance — hostel-wide attendance rules:
// how long a new QR stays valid, and after what time a mark counts as late.
import { NextRequest, NextResponse } from "next/server";

import { fail, loadSelf, serverError } from "@/lib/settings-server";
import { attendanceSettingsSchema } from "@/lib/settings-validation";
import { HostelSettings } from "@/models/HostelSettings";

export async function PATCH(request: NextRequest) {
  try {
    const { user, response } = await loadSelf(request, "warden");
    if (!user) return response;

    const parsed = attendanceSettingsSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return fail(issue?.message ?? "Invalid attendance settings.", 400, String(issue?.path[0] ?? ""));
    }

    const { qrValidityMinutes, lateAfter } = parsed.data;
    await HostelSettings.findOneAndUpdate(
      { key: "default" },
      { $set: { qrValidityMinutes, lateAfter, updatedBy: user._id } },
      { upsert: true, setDefaultsOnInsert: true }
    );

    return NextResponse.json({
      message: "Attendance settings saved.",
      attendance: { qrValidityMinutes, lateAfter: lateAfter || null },
    });
  } catch (error) {
    return serverError("Update attendance settings error", error);
  }
}
