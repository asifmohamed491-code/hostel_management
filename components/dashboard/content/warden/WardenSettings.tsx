"use client";

// WardenSettings.tsx — the Warden "Settings" page: own profile, password and
// bell preferences (same sections as the Super Admin), plus the hostel-wide
// attendance rules a Warden runs every day and the read-only geofence.
// Data: GET /api/warden/settings; each section saves to its own endpoint.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Building2, ChevronRight, Clock, Loader2, MapPin, QrCode, ShieldCheck, Timer } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { NotificationSection } from "@/components/dashboard/content/super-admin/settings/NotificationSection";
import { PasswordSection } from "@/components/dashboard/content/super-admin/settings/PasswordSection";
import { ProfileSection, type Profile } from "@/components/dashboard/content/super-admin/settings/ProfileSection";
import { CARD_BODY, sendSettings, type Notify } from "@/components/dashboard/content/super-admin/settings/shared";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { DashboardReveal } from "@/components/dashboard/motion/DashboardMotion";
import { cn } from "@/lib/cn";
import type { NotificationPreferences } from "@/lib/notification-preferences";

const API = "/api/warden";
const QR_OPTIONS = [30, 60, 120, 180, 240, 360];

interface AttendanceRules {
  qrValidityMinutes: number;
  lateAfter: string | null;
}

interface SettingsData {
  profile: Profile;
  notifications: NotificationPreferences;
  attendance: AttendanceRules;
  hostel: { block: string | null; geofence: { radiusMeters: number; maxAccuracyMeters: number } | null };
}

const durationLabel = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`;

function formatCutoff(value: string) {
  const [h, m] = value.split(":").map(Number);
  const d = new Date(2000, 0, 1, h, m);
  return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
}

function AttendanceSection({ initial, notify }: { initial: AttendanceRules; notify: Notify }) {
  const [minutes, setMinutes] = useState(initial.qrValidityMinutes);
  const [lateOn, setLateOn] = useState(initial.lateAfter !== null);
  const [lateAfter, setLateAfter] = useState(initial.lateAfter ?? "07:30");
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const next: AttendanceRules = { qrValidityMinutes: minutes, lateAfter: lateOn ? lateAfter : null };
  const dirty = JSON.stringify(next) !== JSON.stringify(saved);

  async function save() {
    if (saving || !dirty) return;
    setSaving(true);
    setError(null);
    const result = await sendSettings<{ attendance: AttendanceRules }>(`${API}/settings/attendance`, "PATCH", {
      qrValidityMinutes: minutes,
      lateAfter: lateOn ? lateAfter : "",
    });
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      notify("error", result.message);
      return;
    }
    setSaved(result.data.attendance);
    notify("success", "Attendance settings saved. They apply to the next QR you generate.");
  }

  return (
    <DashboardCard
      title="Attendance Rules"
      subtitle="Used every time you generate the daily QR"
      icon={<QrCode className="h-[18px] w-[18px]" />}
      className="sa-dashboard-card sa-dashboard-card--lilac"
      bodyClassName={`${CARD_BODY} flex flex-col gap-4`}
    >
      <div>
        <p className="flex items-center gap-2 text-[13px] font-semibold text-heading">
          <Timer className="h-4 w-4 text-primary" />
          QR valid for
        </p>
        <p className="mt-0.5 text-[12px] font-medium text-heading/50">Students can scan the QR for this long after you generate it.</p>
        <div role="radiogroup" aria-label="QR validity" className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {QR_OPTIONS.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={minutes === value}
              onClick={() => setMinutes(value)}
              className={cn(
                "rounded-xl border px-2 py-2 text-[12.5px] font-semibold transition-all",
                minutes === value
                  ? "border-primary bg-primary text-white shadow-[0_8px_20px_-10px_rgba(110,66,245,0.8)]"
                  : "border-slate-200/80 bg-white/80 text-heading/70 hover:border-primary/30"
              )}
            >
              {durationLabel(value)}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white/70 p-3.5">
        <button
          type="button"
          role="switch"
          aria-checked={lateOn}
          onClick={() => setLateOn((v) => !v)}
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          <span className="min-w-0">
            <span className="flex items-center gap-2 text-[13px] font-semibold text-heading">
              <Clock className="h-4 w-4 text-primary" />
              Mark late arrivals
            </span>
            <span className="mt-0.5 block text-[12px] font-medium text-heading/50">
              Attendance marked after a set time is recorded as Late in every report.
            </span>
          </span>
          <span aria-hidden className={`flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${lateOn ? "bg-primary" : "bg-slate-300"}`}>
            <span className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${lateOn ? "translate-x-5" : ""}`} />
          </span>
        </button>
        {lateOn && (
          <label className="att-rise mt-3 flex flex-wrap items-center gap-2.5 text-[12.5px] font-semibold text-heading/70">
            Late after
            <input
              type="time"
              value={lateAfter}
              onChange={(e) => setLateAfter(e.target.value)}
              className="rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-[13px] font-semibold text-heading focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {lateAfter && <span className="text-heading/45">({formatCutoff(lateAfter)} IST)</span>}
          </label>
        )}
      </div>

      {error && <p role="alert" className="text-[12.5px] font-semibold text-rose-500">{error}</p>}
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] font-medium text-heading/45">{dirty ? "You have unsaved changes." : "Saved."}</p>
        <button type="button" onClick={save} disabled={!dirty || saving} className="btn btn-primary">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save rules
        </button>
      </div>
    </DashboardCard>
  );
}

function HostelSection({ hostel }: { hostel: SettingsData["hostel"] }) {
  const rows = [
    { Icon: Building2, label: "Your block", value: hostel.block ?? "All blocks" },
    { Icon: MapPin, label: "Attendance radius", value: hostel.geofence ? `${hostel.geofence.radiusMeters} m around the hostel` : "Not configured" },
    { Icon: ShieldCheck, label: "Required GPS accuracy", value: hostel.geofence ? `±${hostel.geofence.maxAccuracyMeters} m or better` : "Not configured" },
  ];
  return (
    <DashboardCard
      title="Hostel & Location"
      subtitle="Set by the administrator"
      icon={<MapPin className="h-[18px] w-[18px]" />}
      className="sa-dashboard-card sa-dashboard-card--mist"
      bodyClassName={`${CARD_BODY} flex flex-col gap-2.5`}
    >
      {rows.map(({ Icon, label, value }) => (
        <div key={label} className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/70 px-3.5 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</span>
            <span className="block truncate text-[13.5px] font-semibold text-heading">{value}</span>
          </span>
        </div>
      ))}
      {!hostel.geofence && (
        <p className="rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[12px] font-semibold text-amber-700">
          Students cannot mark attendance until the hostel location is configured on the server.
        </p>
      )}
    </DashboardCard>
  );
}

export function WardenSettings() {
  const [data, setData] = useState<SettingsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      setError(null);
      try {
        const res = await fetch(`${API}/settings`, { credentials: "include", cache: "no-store", signal: controller.signal });
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message ?? "Unable to load your settings.");
        setData(body as SettingsData);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Unable to load your settings.");
      }
    })();
    return () => controller.abort();
  }, [reloadKey]);

  const notify = useCallback<Notify>((type, message) => setToast({ id: Date.now(), type, message }), []);
  const dismiss = useCallback(() => setToast(null), []);

  return (
    <DashboardReveal ready={data !== null || error !== null} className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      <div>
        <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">Settings</h1>
        <p className="mt-1 text-[13px] font-medium text-heading/55">Your account, notifications and the hostel attendance rules.</p>
        <nav aria-label="Breadcrumb" className="mt-1.5">
          <ol className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <li><Link href="/dashboard/warden" className="transition-colors hover:text-primary">Dashboard</Link></li>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <li aria-current="page" className="text-heading/70">Settings</li>
          </ol>
        </nav>
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <AlertTriangle className="h-6 w-6 text-primary" aria-hidden />
          <p role="alert" className="text-[14px] font-semibold text-heading">{error}</p>
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn btn-primary">Try again</button>
        </div>
      ) : !data ? (
        <div aria-busy="true" aria-label="Loading settings" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[0, 1, 2, 3].map((i) => <div key={i} className="h-[300px] animate-pulse rounded-[22px] bg-white/50" />)}
        </div>
      ) : (
        <div data-reveal-group className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 xl:gap-5">
          <ProfileSection profile={data.profile} notify={notify} apiBase={API} title="Warden Profile" />
          <AttendanceSection initial={data.attendance} notify={notify} />
          <PasswordSection notify={notify} apiBase={API} />
          <div className="flex flex-col gap-4 xl:gap-5">
            <NotificationSection initial={data.notifications} notify={notify} role="warden" apiBase={API} />
            <HostelSection hostel={data.hostel} />
          </div>
        </div>
      )}
      <Toast toast={toast} onDismiss={dismiss} />
    </DashboardReveal>
  );
}
