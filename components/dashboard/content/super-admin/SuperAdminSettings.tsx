"use client";

// SuperAdminSettings.tsx — the Super Admin "Settings" page.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronRight, SlidersHorizontal } from "lucide-react";

import { DashboardReveal } from "@/components/dashboard/motion/DashboardMotion";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { NotificationSection } from "@/components/dashboard/content/super-admin/settings/NotificationSection";
import { PasswordSection } from "@/components/dashboard/content/super-admin/settings/PasswordSection";
import { ProfileSection, type Profile } from "@/components/dashboard/content/super-admin/settings/ProfileSection";
import { CARD_BODY, PRIMARY_BUTTON } from "@/components/dashboard/content/super-admin/settings/shared";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import type { NotificationPreferences } from "@/lib/notification-preferences";

interface SettingsData {
  profile: Profile;
  notifications: NotificationPreferences;
}

export function SuperAdminSettings() {
  const [data, setData] = useState<SettingsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setError(null);
      try {
        const res = await fetch("/api/super-admin/settings", {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message ?? "Unable to load your settings.");
        setData(body as SettingsData);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Unable to load your settings.");
      }
    }

    void load();
    return () => controller.abort();
  }, [reloadKey]);

  const notify = useCallback(
    (type: "success" | "error", message: string) => setToast({ id: Date.now(), type, message }),
    []
  );
  const dismissToast = useCallback(() => setToast(null), []);

  return (
    <DashboardReveal ready={data !== null || error !== null} className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      <div>
        <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">Settings</h1>
        <p className="mt-1 text-[13px] font-medium text-heading/55">Manage your account and notifications.</p>
        <nav aria-label="Breadcrumb" className="mt-1.5">
          <ol className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <li>
              <Link href="/dashboard/super-admin" className="transition-colors hover:text-primary">
                Dashboard
              </Link>
            </li>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <li aria-current="page" className="text-heading/70">
              Settings
            </li>
          </ol>
        </nav>
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <AlertTriangle className="h-6 w-6 text-primary" aria-hidden />
          <p role="alert" className="text-[14px] font-semibold text-heading">
            {error}
          </p>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={PRIMARY_BUTTON}>
            Try again
          </button>
        </div>
      ) : !data ? (
        <div aria-busy="true" aria-label="Loading settings" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-[360px] animate-pulse rounded-[22px] bg-white/50" />
          ))}
        </div>
      ) : (
        <div data-reveal-group className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 xl:gap-5">
          <ProfileSection profile={data.profile} notify={notify} />
          <PasswordSection notify={notify} />
          <NotificationSection initial={data.notifications} notify={notify} />
          <DashboardCard
            title="Application Preferences"
            subtitle="Theme and display options"
            icon={<SlidersHorizontal className="h-[18px] w-[18px]" />}
            className="sa-dashboard-card sa-dashboard-card--mist"
            bodyClassName={CARD_BODY}
          >
            <p className="text-[12.5px] font-medium text-heading/55">
              No theme or display options are available yet. OASYS currently uses a single lavender theme.
            </p>
          </DashboardCard>
        </div>
      )}
      <Toast toast={toast} onDismiss={dismissToast} />
    </DashboardReveal>
  );
}
