// app/api/attendance/status/route.ts
//
// GET /api/attendance/status
// Returns the current active attendance session status for today.
// Used by both Warden (to see current session) and Student (to check
// if an active session exists before attempting to mark).
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" } as const;
import { connectToDatabase } from "@/lib/mongodb";
import "@/models/User";
import { AttendanceSession } from "@/models/AttendanceSession";
import { AttendanceRecord } from "@/models/AttendanceRecord";
import { verifyToken, AUTH_COOKIE_NAME } from "@/lib/jwt";
import { HOSTEL_GEOFENCE } from "@/lib/constants/geofence";
import { getAttendanceDate } from "@/lib/attendance-date";
import { getMyPasskeyStatus, getPasskeyAvailability } from "@/lib/passkey/service";

async function studentPasskeyInfo(studentId: string) {
  const availability = getPasskeyAvailability("student");
  const status = await getMyPasskeyStatus(studentId);
  const required =
    availability.enforcement === "all" ||
    (availability.enforcement === "enrolled" && status.enrollment === "approved");
  return {
    enforcement: availability.enforcement,
    available: availability.available,
    enrollment: status.enrollment,
    ...(status.lastOutcome ? { lastOutcome: status.lastOutcome } : {}),
    required,
  };
}

/**
 * The signed-in student's OWN attendance record for any of the given attendance dates, or null.
 * `studentId` must come from the verified JWT — never from the request.
 */
async function findOwnRecord(studentId: string, dates: string[]) {
  const record = await AttendanceRecord.findOne({ student: studentId, date: { $in: dates } }).sort({ date: -1 });
  if (!record) return null;
  return {
    studentName: record.studentName,
    registerNumber: record.registerNumber,
    roomNumber: record.roomNumber,
    date: record.date,
    markedAt: record.markedAt,
    status: record.status,
    distanceMeters: record.location?.distanceMeters,
    passkeyVerified: Boolean(record.passkeyVerified),
  };
}

export async function GET(request: NextRequest) {
  // ── Auth ──
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ message: "Not authenticated." }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const payload = verifyToken(token);
  if (!payload) {
    return NextResponse.json({ message: "Session expired." }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    await connectToDatabase();

    const today = getAttendanceDate();
    const now = new Date();

    // 1. Look for currently active session first (newest first)
    let session = await AttendanceSession.findOne({
      active: true,
    })
      .sort({ createdAt: -1 })
      .populate("generatedBy", "fullName");

    // 2. If no active session, look for the most recent session for today (which may have expired)
    if (!session) {
      session = await AttendanceSession.findOne({
        date: today,
      })
        .sort({ createdAt: -1 })
        .populate("generatedBy", "fullName");
    }

    // If no session exists at all
    if (!session) {
      // Already-marked detection does not depend on a session existing
      const [studentRecord, passkey] =
        payload.role === "student"
          ? await Promise.all([findOwnRecord(payload.userId, [today]), studentPasskeyInfo(payload.userId)])
          : [null, undefined];

      return NextResponse.json(
        {
          hasActiveSession: false,
          session: null,
          studentRecord,
          ...(passkey ? { passkey } : {}),
          geofence: {
            latitude: HOSTEL_GEOFENCE.latitude,
            longitude: HOSTEL_GEOFENCE.longitude,
            radiusMeters: HOSTEL_GEOFENCE.radiusMeters,
            maxAccuracyMeters: HOSTEL_GEOFENCE.maxAccuracyMeters,
          },
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    // 3. Server timestamp source of truth for expiry
    const isExpired = !session.active || now.getTime() >= new Date(session.expiresAt).getTime();

    // If expired but still marked active in DB, deactivate proactively
    if (session.active && isExpired) {
      await AttendanceSession.updateOne(
        { _id: session._id },
        { $set: { active: false } }
      );
      session.active = false;
    }

    // 4. If requester is a student, check if they've already marked attendance
    // The authoritative date is TODAY (IST), not whatever date the newest session carries: a
    // leftover session from a previous day (never lazily deactivated) must neither make a
    // student look "already marked" today for yesterday's record, nor hide today's record.
    // The session's own date is added only while that session can still accept attendance
    // (e.g. a session started before midnight), because /mark would reject a duplicate for it.
    let studentRecord = null;
    let passkey = undefined;
    if (payload.role === "student") {
      const sessionUsable = session.active && !isExpired;
      const datesToCheck = sessionUsable && session.date && session.date !== today ? [today, session.date] : [today];
      [studentRecord, passkey] = await Promise.all([
        findOwnRecord(payload.userId, datesToCheck),
        studentPasskeyInfo(payload.userId),
      ]);
    }

    // Get warden name from populated field
    const wardenUser = session.generatedBy as unknown as { fullName?: string };
    const wardenName = wardenUser?.fullName || "Warden";

    const isSessionActive = session.active && !isExpired;

    return NextResponse.json(
      {
        hasActiveSession: isSessionActive,
        session: {
          id: session._id.toString(),
          // SECURITY: the raw QR token is for the Warden's display only. Students (and every
          // other role) must obtain it by physically scanning the Warden's QR code.
          ...(payload.role === "warden" ? { token: session.token } : {}),
          date: session.date,
          createdAt: session.createdAt,
          generatedAt: session.generatedAt || session.createdAt,
          expiresAt: session.expiresAt,
          active: isSessionActive,
          expired: isExpired,
          generatedBy: wardenName,
        },
        studentRecord,
        ...(passkey ? { passkey } : {}),
        geofence: {
          latitude: HOSTEL_GEOFENCE.latitude,
          longitude: HOSTEL_GEOFENCE.longitude,
          radiusMeters: HOSTEL_GEOFENCE.radiusMeters,
          maxAccuracyMeters: HOSTEL_GEOFENCE.maxAccuracyMeters,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Attendance status error:", error);
    return NextResponse.json(
      { message: "Something went wrong." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

