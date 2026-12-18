// app/api/passkeys/authenticate/options/route.ts
import { NextRequest, NextResponse } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk, readJsonBody } from "@/lib/passkey/http";
import { parseWith, authenticateOptionsBodySchema } from "@/lib/passkey/validation";
import { AttendanceSession } from "@/models/AttendanceSession";
import { AttendanceRecord } from "@/models/AttendanceRecord";
import { getAttendanceDate } from "@/lib/attendance-date";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";

function extractScannedToken(raw: string): string {
  let token = raw.trim();
  if (token.startsWith("{") && token.endsWith("}")) {
    try {
      const parsed = JSON.parse(token);
      if (parsed && typeof parsed.token === "string") {
        token = parsed.token.trim();
      }
    } catch {
      // preserve raw trimmed token
    }
  }
  return token;
}

// Student: issues a single-use WebAuthn authentication challenge bound to the student
// and the active attendance session represented by the scanned QR token.
export async function POST(request: NextRequest) {
  return runPasskeyRoute(
    request,
    { roles: ["student"], mutating: true, limit: LIMITS.attendanceChallenge },
    async ({ actor, ctx }) => {
      const body = parseWith(authenticateOptionsBodySchema, await readJsonBody(request));
      const scannedToken = extractScannedToken(body.qrToken);
      if (!scannedToken) {
        return NextResponse.json(
          { code: "INVALID_QR", message: "QR code is required to mark attendance." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      const now = new Date();
      const today = getAttendanceDate();
      const session = await AttendanceSession.findOne({ token: scannedToken });

      if (!session) {
        return NextResponse.json(
          { code: "INVALID_QR", message: "QR is no longer valid. Please scan the current attendance QR." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (!session.active && now.getTime() < new Date(session.expiresAt).getTime()) {
        return NextResponse.json(
          { code: "INVALID_QR", message: "QR is no longer valid. Please scan the current attendance QR." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      if (now.getTime() >= new Date(session.expiresAt).getTime()) {
        await AttendanceSession.updateOne({ _id: session._id }, { $set: { active: false } });
        return NextResponse.json(
          { code: "SESSION_EXPIRED", message: "Attendance QR has expired." },
          { status: 410, headers: { "Cache-Control": "no-store" } }
        );
      }

      const currentActiveSession = await AttendanceSession.findOne({ active: true }).sort({ createdAt: -1 });
      if (!currentActiveSession || currentActiveSession._id.toString() !== session._id.toString()) {
        return NextResponse.json(
          { code: "INVALID_QR", message: "QR is no longer valid. Please scan the current attendance QR." },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      const attendanceDate = session.date || today;
      const existingRecord = await AttendanceRecord.findOne({
        student: actor.id,
        date: attendanceDate,
      }).lean();
      if (existingRecord) {
        return NextResponse.json(
          { code: "ALREADY_MARKED", message: "Attendance already marked." },
          { status: 409, headers: { "Cache-Control": "no-store" } }
        );
      }

      const result = await service.startAttendanceAuthentication({
        studentId: actor.id,
        attendanceSessionId: session._id.toString(),
        ctx,
        now,
      });

      return jsonOk(result);
    }
  );
}
