// lib/attendance-date.ts
//
// Single definition of the attendance BUSINESS DATE ("YYYY-MM-DD", stored in
// AttendanceSession.date / AttendanceRecord.date): the calendar date in Asia/Kolkata (IST).
//
// Why: the server may run in UTC (e.g. a cloud host) or in IST (a dev laptop). Using
// toISOString() (UTC) or getDate()/getDay() (server-local) makes the attendance date flip at
// the wrong moment: between 00:00 and 05:30 IST the UTC date is still "yesterday".
//
// Only use this for business dates. True timestamps (createdAt, markedAt, expiresAt, audit
// logs) must stay real instants (Date / ISO strings) — do NOT route those through here.
//
// Pure functions, no Node/Mongo imports → safe to import from client components too.

export const ATTENDANCE_TIME_ZONE = "Asia/Kolkata";

const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: ATTENDANCE_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Attendance business date (IST calendar day) for the given instant. */
export function getAttendanceDate(now: Date = new Date()): string {
  const parts = dateFormatter.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function parseDateString(date: string): [number, number, number] {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  return [y, m, d];
}

/** Pure calendar arithmetic on a "YYYY-MM-DD" string (no timezone involved). */
export function addDaysToAttendanceDate(date: string, days: number): string {
  const [y, m, d] = parseDateString(date);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Dates of the current IST week, Monday first.
 * `days` = 6 → Mon–Sat, 7 → Mon–Sun.
 */
export function getAttendanceWeekDates(now: Date = new Date(), days = 7): string[] {
  const today = getAttendanceDate(now);
  const [y, m, d] = parseDateString(today);
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = addDaysToAttendanceDate(today, mondayOffset);
  return Array.from({ length: days }, (_, i) => addDaysToAttendanceDate(monday, i));
}
