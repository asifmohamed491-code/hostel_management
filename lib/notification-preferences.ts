// Notification types the app actually sends, grouped into the preferences a
// user can switch off for their own bell. Each role only
// sees (and stores) the switches for notifications it really receives.
import type { UserRole } from "@/models/User";

const ALL_PREFERENCES = {
  studentAttendance: {
    label: "Student attendance activity",
    description: "Alerts when students mark their attendance.",
    titles: ["Attendance Marked", "Student Attendance Marked"],
  },
  attendanceSession: {
    label: "Attendance session opened",
    description: "Alerts when the daily attendance session opens.",
    titles: ["Attendance Open"],
  },
  foodFeedback: {
    label: "Low food ratings",
    description: "Alerts when a student rates a meal 1 or 2 stars.",
    titles: ["Low Food Rating"],
  },
  attendanceReceipt: {
    label: "Attendance confirmations",
    description: "A receipt each time your attendance is recorded.",
    titles: ["Attendance Marked"],
  },
  roomUpdates: {
    label: "Room changes",
    description: "When the warden allots, moves or vacates your room.",
    titles: ["Room Allotted", "Room Vacated"],
  },
  feedbackReplies: {
    label: "Food feedback replies",
    description: "When the warden responds to your meal feedback.",
    titles: ["Food Feedback Response"],
  },
} as const;

export type NotificationPreferenceKey = keyof typeof ALL_PREFERENCES;
export type NotificationPreferences = Partial<Record<NotificationPreferenceKey, boolean>>;

const ROLE_KEYS: Record<UserRole, NotificationPreferenceKey[]> = {
  super_admin: ["studentAttendance", "attendanceSession"],
  warden: ["studentAttendance", "foodFeedback"],
  student: ["attendanceSession", "attendanceReceipt", "roomUpdates", "feedbackReplies"],
};

export type PreferenceRole = keyof typeof ROLE_KEYS;

export function preferenceOptions(role: PreferenceRole) {
  return ROLE_KEYS[role].map((key) => ({ key, ...ALL_PREFERENCES[key] }));
}

/** The Super Admin list (kept for existing callers). */
export const NOTIFICATION_PREFERENCES = preferenceOptions("super_admin");

type Stored = NotificationPreferences | null | undefined;

/** This role's switches; anything not explicitly switched off is on. */
export function toNotificationPreferences(stored: Stored, role: PreferenceRole = "super_admin"): NotificationPreferences {
  return Object.fromEntries(ROLE_KEYS[role].map((key) => [key, stored?.[key] !== false]));
}

export function mutedNotificationTitles(stored: Stored, role: PreferenceRole = "super_admin"): string[] {
  return ROLE_KEYS[role].filter((key) => stored?.[key] === false).flatMap((key) => [...ALL_PREFERENCES[key].titles]);
}
