// app/api/device/attendance/state/route.ts
//
// GET /api/device/attendance/state
// Polled by the ESP32 attendance terminal. ONE authenticated request returns everything the
// terminal needs:
//   • the current attendance QR payload (only while a session is active and unexpired)
//   • the session state ("active" | "expired" | "none") so the TFT can show the right screen
//   • recent QR scan outcomes ("verified" | "invalid" | "expired") for the result screens
//
// SECURITY
//   • Device-key auth only (lib/device-auth.ts). User cookies/JWTs are NOT accepted here.
//   • The QR token is returned only to an authenticated device, only while the session is
//     active and unexpired. It is never included for "expired" / "none".
//   • No personal data of any kind: events carry a type and an age, never a student.
//   • Read-only: this route writes nothing (it does not deactivate expired sessions).
//   • Not cacheable.
//
// The Warden dashboard / generate route are untouched; this only READS the same session
// document the Warden page already created.
import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { AttendanceSession } from "@/models/AttendanceSession";
import { QrScanEvent } from "@/models/QrScanEvent";
import { authenticateDevice } from "@/lib/device-auth";
import { getAttendanceDate } from "@/lib/attendance-date";

export const dynamic = "force-dynamic";

// The terminal de-duplicates by event id, so the server simply returns everything recent
// (no cursor to get out of sync). Ages are relative → the device needs no clock.
const EVENT_WINDOW_MS = 15_000;
const MAX_EVENTS = 8;

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: NextRequest) {
  const auth = authenticateDevice(request);
  if (!auth.ok) {
    return NextResponse.json({ message: auth.message }, { status: auth.status, headers: NO_STORE });
  }

  try {
    await connectToDatabase();

    const now = new Date();
    const nowMs = now.getTime();

    // The newest session decides the state (same createdAt ordering the existing status route
    // uses; _id breaks a tie so two sessions created in the same millisecond are still ordered).
    const latest = await AttendanceSession.findOne().sort({ createdAt: -1, _id: -1 }).lean();

    let session: { state: "active" | "expired" | "none"; token?: string; expiresInSec?: number } = {
      state: "none",
    };

    if (latest) {
      const expiresMs = new Date(latest.expiresAt).getTime();
      if (latest.active && nowMs < expiresMs) {
        session = {
          state: "active",
          token: latest.token,
          expiresInSec: Math.max(1, Math.floor((expiresMs - nowMs) / 1000)),
        };
      } else if (nowMs >= expiresMs && latest.date === getAttendanceDate(now)) {
        // Expired today. (Lazy deactivation elsewhere may have flipped `active`; the expiry
        // time is the source of truth, so this stays stable either way.)
        session = { state: "expired" };
      }
      // anything else (older day / deactivated before expiry) → "none"
    }

    const events = await QrScanEvent.find({ createdAt: { $gte: new Date(nowMs - EVENT_WINDOW_MS) } })
      .sort({ createdAt: 1 })
      .limit(MAX_EVENTS)
      .lean();

    return NextResponse.json(
      {
        serverTime: now.toISOString(),
        session,
        events: events.map((e) => ({
          id: e._id.toString(),
          type: e.type,
          ageMs: Math.max(0, nowMs - new Date(e.createdAt).getTime()),
        })),
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("Device attendance state error:", error);
    return NextResponse.json({ message: "Something went wrong." }, { status: 500, headers: NO_STORE });
  }
}
