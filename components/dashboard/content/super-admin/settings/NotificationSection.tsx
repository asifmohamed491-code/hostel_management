"use client";

import { useState } from "react";
import { Bell } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { CARD_BODY, sendSettings, type Notify } from "@/components/dashboard/content/super-admin/settings/shared";
import {
  preferenceOptions,
  type NotificationPreferenceKey,
  type NotificationPreferences,
  type PreferenceRole,
} from "@/lib/notification-preferences";

export function NotificationSection({
  initial,
  notify,
  role = "super_admin",
  apiBase = "/api/super-admin",
}: {
  initial: NotificationPreferences;
  notify: Notify;
  role?: PreferenceRole;
  apiBase?: string;
}) {
  const [preferences, setPreferences] = useState(initial);
  const [saving, setSaving] = useState(false);

  async function toggle(key: NotificationPreferenceKey) {
    if (saving) return;
    setSaving(true);
    const next = { ...preferences, [key]: preferences[key] === false };
    const result = await sendSettings(`${apiBase}/settings/notifications`, "PATCH", next);
    setSaving(false);
    if (!result.ok) {
      notify("error", result.message);
      return;
    }
    setPreferences(next);
    notify("success", "Notification preference saved.");
  }

  return (
    <DashboardCard
      title="Notification Preferences"
      subtitle="What appears in your notification bell"
      icon={<Bell className="h-[18px] w-[18px]" />}
      className="sa-dashboard-card sa-dashboard-card--violet"
      bodyClassName={`${CARD_BODY} flex flex-col gap-2.5`}
    >
      {preferenceOptions(role).map(({ key, label, description }) => (
        <button
          key={key}
          type="button"
          role="switch"
          aria-checked={preferences[key] !== false}
          onClick={() => toggle(key)}
          disabled={saving}
          className="sa-student-action-btn flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white/80 px-3.5 py-3 text-left disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
        >
          <span className="min-w-0">
            <span className="block text-[13px] font-semibold text-heading">{label}</span>
            <span className="block text-[12px] font-medium text-heading/50">{description}</span>
          </span>
          <span
            aria-hidden
            className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${preferences[key] !== false ? "bg-primary" : "bg-slate-300"}`}
          >
            <span className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${preferences[key] !== false ? "translate-x-5" : ""}`} />
          </span>
        </button>
      ))}
      <p className="text-[12px] font-medium text-heading/50">Changes apply to the bell from the next page load.</p>
    </DashboardCard>
  );
}
