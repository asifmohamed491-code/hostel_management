// lib/device-auth.ts
//
// Authentication for the ESP32 attendance terminal (a device, not a user).
// The existing cookie/JWT user auth is NOT reused: a device has no login session, and a
// leaked device key must never be usable as a user account (and vice-versa).
//
//   Server:  ESP32_DEVICE_KEY=<long random secret>   (>= 24 chars, see README)
//   Device:  Authorization: Bearer <same secret>
//
// Fails CLOSED: if the key is not configured (or too short) every device request is refused.
import crypto from "crypto";
import type { NextRequest } from "next/server";

export const MIN_DEVICE_KEY_LENGTH = 24;

export type DeviceAuthResult =
  | { ok: true }
  | { ok: false; status: 401 | 503; message: string };

const sha256 = (value: string) => crypto.createHash("sha256").update(value).digest();

export function authenticateDevice(request: NextRequest): DeviceAuthResult {
  const expected = process.env.ESP32_DEVICE_KEY?.trim();
  if (!expected || expected.length < MIN_DEVICE_KEY_LENGTH) {
    return { ok: false, status: 503, message: "Device access is not configured." };
  }

  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)\s*$/i.exec(header);
  if (!match || !match[1]) {
    return { ok: false, status: 401, message: "Unauthorized." };
  }

  // Compare fixed-length digests in constant time (no early exit, no length leak)
  const matches = crypto.timingSafeEqual(sha256(match[1]), sha256(expected));
  return matches ? { ok: true } : { ok: false, status: 401, message: "Unauthorized." };
}
