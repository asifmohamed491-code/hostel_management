// lib/notifications.ts
// Server helpers shared by /api/notifications and /api/notifications/[id]:
// which notifications a user may see, and how one is sent to the client.
import type { JwtPayload } from "@/lib/jwt";
import { User } from "@/models/User";
import { mutedNotificationTitles } from "@/lib/notification-preferences";

/** Mongo filter for the notifications this user may see. */
export async function visibleNotificationsFilter(payload: JwtPayload) {
  // Super Admin and Warden Settings can hide notification types from their own bell.
  let muted: Record<string, unknown> = {};
  if (payload.role === "super_admin" || payload.role === "warden") {
    const self = await User.findById(payload.userId).select("notificationPreferences").lean();
    const titles = mutedNotificationTitles(self?.notificationPreferences, payload.role);
    if (titles.length > 0) muted = { title: { $nin: titles } };
  }
  return {
    muted,
    own: {
      ...muted,
      $or: [{ recipient: payload.userId }, { recipient: null }, { recipient: { $exists: false } }],
    },
  };
}

interface StoredNotification {
  _id: { toString(): string };
  title: string;
  message: string;
  href?: string;
  readAt?: Date;
  createdAt?: Date;
}

export function serializeNotification(notification: StoredNotification) {
  let message = notification.message;
  // Attendance notifications show the real IST time from the stored createdAt.
  if (
    (notification.title === "Attendance Marked" || notification.title === "Student Attendance Marked") &&
    notification.createdAt
  ) {
    const istTime = new Date(notification.createdAt).toLocaleTimeString("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
    message = message.replace(/\bat\s+\d{1,2}:\d{2}(?::\d{2})?\s*(?:[apAP][mM])?\.?/i, `at ${istTime}.`);
  }

  return {
    id: notification._id.toString(),
    title: notification.title,
    message,
    href: notification.href,
    read: Boolean(notification.readAt),
    createdAt: notification.createdAt,
  };
}
