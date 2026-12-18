﻿// app/api/attendance/generate/route.ts
//
// POST /api/attendance/generate
// Warden-only: creates a new attendance session for today.
// Deactivates any previous session for the same date, then creates
// a fresh one with a cryptographically random token.
// Sends "Attendance Open" notification to all students.
import crypto from "crypto";

export const dynamic = "force-dynamic";
import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/models/User";
import { AttendanceSession } from "@/models/AttendanceSession";
import { Notification } from "@/models/Notification";
import { verifyToken, AUTH_COOKIE_NAME } from "@/lib/jwt";
import { getAttendanceDate } from "@/lib/attendance-date";
import { getAttendanceSettings } from "@/lib/hostel-settings";

export async function POST(request: NextRequest) {
  // â”€â”€ Auth â”€â”€
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ message: "Not authenticated." }, { status: 401 });
  }

  const payload = verifyToken(token);
  if (!payload) {
    return NextResponse.json({ message: "Session expired." }, { status: 401 });
  }

  // â”€â”€ Role check â”€â”€
  if (payload.role !== "warden") {
    return NextResponse.json({ message: "Forbidden." }, { status: 403 });
  }

  try {
    await connectToDatabase();

    // Independent reads/writes run together: each one is a round trip to the
    // database, and doing them one after another made Generate feel slow.
    const [warden, students] = await Promise.all([
      User.findById(payload.userId).select("fullName").lean(),
      User.find({ role: "student" }).select("_id").lean(),
    ]);
    if (!warden) {
      return NextResponse.json({ message: "Warden not found." }, { status: 404 });
    }

    // Attendance business date = IST calendar day (expiry/audit timestamps below stay real instants)
    const today = getAttendanceDate();

    // 1. Invalidate/close ALL previous active sessions immediately
    await AttendanceSession.updateMany({ active: true }, { $set: { active: false } });

    // 2. Generate secure random token
    const sessionToken = `OASYS-${crypto.randomBytes(16).toString("hex").toUpperCase()}-${Date.now()}`;

    // 3. Server timestamp source of truth: valid for the QR validity set in
    //    Warden Settings (3 hours unless changed), counted from generation time
    const generatedAt = new Date();
    const { qrValidityMinutes } = await getAttendanceSettings();
    const expiresAt = new Date(generatedAt.getTime() + qrValidityMinutes * 60 * 1000);

    // 4. Create the session and broadcast "Attendance Open" to every student together
    const [session] = await Promise.all([
      AttendanceSession.create({
        token: sessionToken,
        generatedBy: warden._id,
        date: today,
        createdAt: generatedAt,
        generatedAt,
        expiresAt,
        active: true,
      }),
      students.length
        ? Notification.insertMany(
            students.map((student) => ({
              recipient: student._id,
              title: "Attendance Open",
              message: "Today's hostel attendance is now open. Please mark your attendance.",
              href: "/dashboard/student/attendance",
            })),
            { ordered: false }
          )
        : null,
    ]);

    return NextResponse.json(
      {
        message: "Attendance session created.",
        session: {
          id: session._id.toString(),
          token: session.token,
          date: session.date,
          createdAt: session.createdAt,
          generatedAt: session.generatedAt || session.createdAt,
          expiresAt: session.expiresAt,
          active: session.active,
          expired: false,
          generatedBy: warden.fullName,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Generate attendance session error:", error);
    return NextResponse.json(
      { message: "Something went wrong. Please try again." },
      { status: 500 }
    );
  }
}
