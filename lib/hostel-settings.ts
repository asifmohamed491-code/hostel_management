// lib/hostel-settings.ts — read the hostel-wide attendance settings (server only).
import { HostelSettings } from "@/models/HostelSettings";

export const DEFAULT_QR_VALIDITY_MINUTES = 180;
export const QR_VALIDITY_OPTIONS = [30, 60, 120, 180, 240, 360] as const;

export interface AttendanceSettings {
  qrValidityMinutes: number;
  /** "HH:MM" in IST, or null when attendance is never marked late. */
  lateAfter: string | null;
}

export async function getAttendanceSettings(): Promise<AttendanceSettings> {
  const doc = await HostelSettings.findOne({ key: "default" }).select("qrValidityMinutes lateAfter").lean();
  return {
    qrValidityMinutes: doc?.qrValidityMinutes ?? DEFAULT_QR_VALIDITY_MINUTES,
    lateAfter: doc?.lateAfter ? doc.lateAfter : null,
  };
}

/** True when `at` (a real instant) is after the "HH:MM" cutoff on the IST clock. */
export function isLate(at: Date, lateAfter: string | null): boolean {
  if (!lateAfter) return false;
  const clock = at.toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
  return clock > lateAfter;
}
