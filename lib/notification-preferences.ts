// Notification types the app actually sends (see app/api/attendance/*), grouped
// into the preferences a Super Admin can switch off for their own bell.
export const NOTIFICATION_PREFERENCES = [
  {
    key: "studentAttendance",
    label: "Student attendance activity",
    description: "Alerts when students mark their attendance.",
    titles: ["Attendance Marked", "Student Attendance Marked"],
  },
  {
    key: "attendanceSession",
    label: "Attendance session opened",
    description: "Alerts when the daily attendance session opens.",
    titles: ["Attendance Open"],
  },
] as const;

export type NotificationPreferenceKey = (typeof NOTIFICATION_PREFERENCES)[number]["key"];
export type NotificationPreferences = Record<NotificationPreferenceKey, boolean>;

type Stored = Partial<NotificationPreferences> | null | undefined;

/** Anything not explicitly switched off is on. */
export function toNotificationPreferences(stored: Stored): NotificationPreferences {
  return {
    studentAttendance: stored?.studentAttendance !== false,
    attendanceSession: stored?.attendanceSession !== false,
  };
}

export function mutedNotificationTitles(stored: Stored): string[] {
  const preferences = toNotificationPreferences(stored);
  return NOTIFICATION_PREFERENCES.filter((p) => !preferences[p.key]).flatMap((p) => [...p.titles]);
}
