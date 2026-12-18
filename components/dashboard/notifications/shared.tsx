"use client";

// Shared by the Topbar bell, /dashboard/notifications and /dashboard/notifications/[id].
import { useCallback, useEffect, useState } from "react";
import { Bell, CalendarCheck2, ScrollText, UtensilsCrossed, Wrench, type LucideIcon } from "lucide-react";
import type { UserRole } from "@/models/User";

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  href?: string;
  read: boolean;
  createdAt: string;
}

/** Fired after a notification changes, so every open list refreshes. */
const CHANGED = "oasys:notifications-changed";

export const NOTIFICATIONS_HREF = "/dashboard/notifications";
export const notificationHref = (id: string) => `${NOTIFICATIONS_HREF}/${id}`;

export const ROLE_HOME: Record<UserRole, string> = {
  super_admin: "/dashboard/super-admin",
  warden: "/dashboard/warden",
  student: "/dashboard/student",
};

export function notificationIcon(title: string): LucideIcon {
  const t = title.toLowerCase();
  if (t.includes("attendance")) return CalendarCheck2;
  if (t.includes("maintenance") || t.includes("request")) return Wrench;
  if (t.includes("food") || t.includes("menu") || t.includes("meal")) return UtensilsCrossed;
  if (t.includes("rule")) return ScrollText;
  return Bell;
}

export function timeAgo(value: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - new Date(value).getTime()) / 1000));
  if (seconds < 45) return "Just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(value).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short" });
}

export function fullDateTime(value: string): string {
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

/** "Today", "Yesterday" or the date, for grouping the full list. */
export function dayLabel(value: string): string {
  const key = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const day = key(new Date(value));
  const today = new Date();
  if (day === key(today)) return "Today";
  if (day === key(new Date(today.getTime() - 864e5))) return "Yesterday";
  return new Date(value).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

async function patch(body: object) {
  await fetch("/api/notifications", {
    method: "PATCH",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => undefined);
  window.dispatchEvent(new Event(CHANGED));
}

export const markNotificationRead = (id: string) => patch({ notificationId: id });
export const markAllNotificationsRead = () => patch({ all: true });

/** The user's notifications, kept fresh across the bell and the pages. */
export function useNotifications() {
  const [notifications, setNotifications] = useState<NotificationItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { credentials: "include", cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || "Could not load notifications.");
      setNotifications(data.notifications ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load notifications.");
    }
  }, []);

  useEffect(() => {
    void load();
    const refresh = () => void load();
    window.addEventListener(CHANGED, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener(CHANGED, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [load]);

  /** Shows the change at once; the server call follows. */
  const markRead = useCallback((id: string) => {
    setNotifications((list) => list?.map((n) => (n.id === id ? { ...n, read: true } : n)) ?? list);
    void markNotificationRead(id);
  }, []);

  const markAllRead = useCallback(() => {
    setNotifications((list) => list?.map((n) => ({ ...n, read: true })) ?? list);
    void markAllNotificationsRead();
  }, []);

  return { notifications, error, reload: load, markRead, markAllRead };
}
