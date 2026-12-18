"use client";

// StudentSettings.tsx — the Student "Settings" page: an identity header, the
// contact number they manage, password, bell preferences, and their
// attendance device (passkey) with the hostel's attendance rules.
// Data: GET /api/student/settings; each section saves to its own endpoint.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { startRegistration } from "@simplewebauthn/browser";
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  CalendarDays,
  ChevronRight,
  Clock,
  Fingerprint,
  GraduationCap,
  Hourglass,
  IdCard,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Smartphone,
  Timer,
  UserRound,
} from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { NotificationSection } from "@/components/dashboard/content/super-admin/settings/NotificationSection";
import { PasswordSection } from "@/components/dashboard/content/super-admin/settings/PasswordSection";
import { CARD_BODY, sendSettings, type Notify } from "@/components/dashboard/content/super-admin/settings/shared";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { DashboardReveal } from "@/components/dashboard/motion/DashboardMotion";
import { USER_UPDATED_EVENT } from "@/hooks/useCurrentUser";
import { cn } from "@/lib/cn";
import type { NotificationPreferences } from "@/lib/notification-preferences";
import { studentContactSchema } from "@/lib/settings-validation";
import { getInitials } from "@/lib/user-display";

const API = "/api/student";

interface StudentProfile {
  fullName: string;
  email: string;
  phone: string;
  registerNumber: string | null;
  department: string | null;
  year: string | null;
  hostelBlock: string | null;
  roomNumber: string | null;
  memberSince: string | null;
}

interface PasskeyStatus {
  enrollment: "none" | "pending_approval" | "approved";
  device?: { label: string; registeredAt: string; approvedAt?: string; lastUsedAt?: string };
  registrationAuthorized: boolean;
  authorizationExpiresAt?: string;
  lastOutcome?: "rejected" | "revoked";
}

interface SettingsData {
  profile: StudentProfile;
  notifications: NotificationPreferences;
  passkey: PasskeyStatus;
  attendance: { qrValidityMinutes: number; lateAfter: string | null; radiusMeters: number | null };
}

const formatDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : null;

const formatDateTime = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })
    : null;

function formatCutoff(value: string) {
  const [h, m] = value.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
}

const durationLabel = (minutes: number) =>
  minutes < 60 ? `${minutes} minutes` : `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`;

/* ------------------------------------------------------------------ */
/* Identity header                                                     */
/* ------------------------------------------------------------------ */

function IdentityCard({ profile, passkey }: { profile: StudentProfile; passkey: PasskeyStatus }) {
  const chips = [
    profile.registerNumber && { Icon: IdCard, text: profile.registerNumber },
    (profile.department || profile.year) && {
      Icon: GraduationCap,
      text: [profile.department, profile.year && `Year ${profile.year}`].filter(Boolean).join(" · "),
    },
    { Icon: Building2, text: profile.roomNumber ? `${profile.hostelBlock ?? "Hostel"} · Room ${profile.roomNumber}` : "Room not allotted yet" },
    profile.memberSince && { Icon: CalendarDays, text: `Joined ${formatDate(profile.memberSince)}` },
  ].filter(Boolean) as { Icon: typeof IdCard; text: string }[];

  const verified = passkey.enrollment === "approved";

  return (
    <section className="sa-dashboard-card sa-dashboard-card--violet relative overflow-hidden rounded-[22px] border border-white/60 bg-gradient-to-br from-white/90 via-[#F3EEFF]/90 to-[#E6DCFF]/80 p-5 backdrop-blur-[30px] sm:p-6">
      <span aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#8B5CF6]/20 blur-3xl" />
      <span aria-hidden className="pointer-events-none absolute -bottom-24 left-1/3 h-48 w-48 rounded-full bg-[#C4B5FD]/30 blur-3xl" />

      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
        <div className="relative shrink-0 self-start sm:self-center">
          <span className="flex h-[72px] w-[72px] items-center justify-center rounded-[22px] bg-gradient-to-br from-[#7C4DFF] to-[#4C1D95] text-[24px] font-bold tracking-wide text-white shadow-[0_18px_40px_-16px_rgba(110,66,245,0.9)] sm:h-20 sm:w-20">
            {getInitials(profile.fullName) || <UserRound className="h-8 w-8" />}
          </span>
          {verified && (
            <span
              title="Attendance device verified"
              className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-emerald-500 text-white shadow"
            >
              <BadgeCheck className="h-4 w-4" />
            </span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary/70">Student account</p>
          <h2 className="mt-0.5 truncate text-[20px] font-bold text-heading sm:text-[24px]">{profile.fullName}</h2>
          <p className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] font-medium text-heading/55">
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{profile.email}</span>
          </p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {chips.map(({ Icon, text }) => (
              <li
                key={text}
                className="flex items-center gap-1.5 rounded-full border border-white/80 bg-white/75 px-3 py-1.5 text-[12px] font-semibold text-heading/75 shadow-[0_6px_16px_-12px_rgba(76,29,149,0.6)]"
              >
                <Icon className="h-3.5 w-3.5 text-primary" />
                {text}
              </li>
            ))}
          </ul>
        </div>

        <Link
          href="/dashboard/student/account"
          className="btn btn-glass btn-sm shrink-0 self-start sm:self-center"
        >
          Account details
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Contact details                                                     */
/* ------------------------------------------------------------------ */

function ReadOnlyRow({ Icon, label, value }: { Icon: typeof Mail; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200/70 bg-white/55 px-3.5 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</span>
        <span className="block truncate text-[13.5px] font-semibold text-heading">{value}</span>
      </span>
      <Lock className="h-3.5 w-3.5 shrink-0 text-heading/30" aria-label="Managed by the hostel office" />
    </div>
  );
}

function ContactSection({ profile, notify }: { profile: StudentProfile; notify: Notify }) {
  const [phone, setPhone] = useState(profile.phone);
  const [saved, setSaved] = useState(profile.phone);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = phone.trim() !== saved;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!dirty || saving) return;
    const parsed = studentContactSchema.safeParse({ phone });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid phone number.");
      return;
    }
    setSaving(true);
    setError(null);
    const result = await sendSettings<{ phone: string }>(`${API}/settings/profile`, "PATCH", parsed.data);
    setSaving(false);
    if (!result.ok) {
      setError(result.message);
      notify("error", result.message);
      return;
    }
    setSaved(result.data.phone);
    setPhone(result.data.phone);
    window.dispatchEvent(new Event(USER_UPDATED_EVENT));
    notify("success", result.data.phone ? "Phone number updated." : "Phone number removed.");
  }

  return (
    <DashboardCard
      title="Contact Details"
      subtitle="How the warden can reach you"
      icon={<UserRound className="h-[18px] w-[18px]" />}
      className="sa-dashboard-card sa-dashboard-card--pearl"
      bodyClassName={`${CARD_BODY} flex flex-col gap-2.5`}
    >
      <ReadOnlyRow Icon={UserRound} label="Full name" value={profile.fullName} />
      <ReadOnlyRow Icon={Mail} label="Email" value={profile.email} />
      <ReadOnlyRow Icon={IdCard} label="Register number" value={profile.registerNumber ?? "Not available"} />

      <form onSubmit={save} noValidate className="mt-1 flex flex-col gap-2">
        <label htmlFor="student-phone" className="text-[13px] font-semibold text-heading">
          Phone number
        </label>
        <div
          className={cn(
            "flex items-center gap-2.5 rounded-2xl border bg-white/85 px-3.5 transition-shadow focus-within:ring-2 focus-within:ring-primary/30",
            error ? "border-rose-300" : "border-slate-200/80 focus-within:border-primary/40"
          )}
        >
          <Phone className="h-4 w-4 shrink-0 text-primary/70" />
          <input
            id="student-phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setError(null);
            }}
            placeholder="10-digit mobile number"
            aria-invalid={!!error}
            aria-describedby={error ? "student-phone-error" : "student-phone-help"}
            className="h-12 min-w-0 flex-1 bg-transparent text-[14px] font-semibold text-heading placeholder:font-medium placeholder:text-heading/35 focus:outline-none"
          />
        </div>
        {error ? (
          <p id="student-phone-error" role="alert" className="text-[12.5px] font-semibold text-rose-500">{error}</p>
        ) : (
          <p id="student-phone-help" className="text-[12px] font-medium text-heading/50">
            Name, email and register number are managed by the hostel office.
          </p>
        )}
        <button type="submit" disabled={!dirty || saving} className="btn btn-primary mt-1 sm:self-end">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save phone
        </button>
      </form>
    </DashboardCard>
  );
}

/* ------------------------------------------------------------------ */
/* Attendance device (passkey) + hostel rules                          */
/* ------------------------------------------------------------------ */

function DeviceSection({
  passkey,
  attendance,
  notify,
  onChanged,
}: {
  passkey: PasskeyStatus;
  attendance: SettingsData["attendance"];
  notify: Notify;
  onChanged: () => void;
}) {
  const [registering, setRegistering] = useState(false);
  const canRegister = passkey.enrollment === "none" && passkey.registrationAuthorized;

  async function register() {
    if (registering) return;
    setRegistering(true);
    try {
      const start = await sendSettings<{ challengeId: string; options: Parameters<typeof startRegistration>[0]["optionsJSON"] }>(
        "/api/passkeys/register/options",
        "POST",
        {}
      );
      if (!start.ok) throw new Error(start.message);
      const response = await startRegistration({ optionsJSON: start.data.options });
      const finish = await sendSettings("/api/passkeys/register/verify", "POST", {
        challengeId: start.data.challengeId,
        response,
      });
      if (!finish.ok) throw new Error(finish.message);
      notify("success", "Device registered. The warden will approve it shortly.");
      onChanged();
    } catch (err) {
      const cancelled = err instanceof Error && err.name === "NotAllowedError";
      notify("error", cancelled ? "Registration was cancelled." : err instanceof Error ? err.message : "Could not register this device.");
    } finally {
      setRegistering(false);
    }
  }

  const status = (() => {
    if (passkey.enrollment === "approved")
      return { tone: "ok" as const, Icon: ShieldCheck, title: "Device verified", text: "This device can be used to mark attendance." };
    if (passkey.enrollment === "pending_approval")
      return { tone: "wait" as const, Icon: Hourglass, title: "Waiting for approval", text: "The warden needs to approve your device before you can use it." };
    if (canRegister)
      return {
        tone: "action" as const,
        Icon: Fingerprint,
        title: "Ready to register",
        text: `The warden has allowed you to register a device${passkey.authorizationExpiresAt ? ` until ${formatDateTime(passkey.authorizationExpiresAt)}` : ""}.`,
      };
    return {
      tone: "idle" as const,
      Icon: Smartphone,
      title: passkey.lastOutcome === "revoked" ? "Device removed" : passkey.lastOutcome === "rejected" ? "Device not approved" : "No device registered",
      text: "Ask the warden to allow device registration, then come back here.",
    };
  })();

  const toneClass = {
    ok: "border-emerald-200 bg-emerald-50/80 text-emerald-600",
    wait: "border-amber-200 bg-amber-50/80 text-amber-600",
    action: "border-primary/25 bg-primary/[0.06] text-primary",
    idle: "border-slate-200/80 bg-white/70 text-heading/50",
  }[status.tone];

  const device = passkey.device;
  const rules = [
    { Icon: Timer, label: "QR stays open for", value: durationLabel(attendance.qrValidityMinutes) },
    { Icon: Clock, label: "Marked late after", value: attendance.lateAfter ? `${formatCutoff(attendance.lateAfter)} IST` : "No late cut-off" },
    { Icon: MapPin, label: "Must be within", value: attendance.radiusMeters ? `${attendance.radiusMeters} m of the hostel` : "Not configured" },
  ];

  return (
    <DashboardCard
      title="Attendance Device"
      subtitle="Your passkey and today's attendance rules"
      icon={<Fingerprint className="h-[18px] w-[18px]" />}
      className="sa-dashboard-card sa-dashboard-card--lilac"
      bodyClassName={`${CARD_BODY} flex flex-col gap-3`}
    >
      <div className={cn("flex items-start gap-3 rounded-2xl border p-3.5", toneClass)}>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/80 shadow-sm">
          <status.Icon className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13.5px] font-bold text-heading">{status.title}</span>
          <span className="mt-0.5 block text-[12px] font-medium text-heading/60">{status.text}</span>
        </span>
      </div>

      {device && (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {[
            { label: "Device", value: device.label },
            { label: "Registered", value: formatDate(device.registeredAt) ?? "—" },
            { label: "Last used", value: formatDateTime(device.lastUsedAt) ?? "Not used yet" },
          ].map(({ label, value }) => (
            <div key={label} className="rounded-xl border border-slate-200/70 bg-white/60 px-3 py-2.5">
              <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-heading/45">{label}</dt>
              <dd className="mt-0.5 truncate text-[13px] font-semibold text-heading">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {canRegister && (
        <button type="button" onClick={register} disabled={registering} className="btn btn-primary">
          {registering ? <Loader2 className="h-4 w-4 animate-spin" /> : <Fingerprint className="h-4 w-4" />}
          Register this device
        </button>
      )}

      <div className="mt-1 border-t border-slate-200/70 pt-3">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-heading/45">Hostel attendance rules</p>
        <ul className="flex flex-col gap-2">
          {rules.map(({ Icon, label, value }) => (
            <li key={label} className="flex items-center justify-between gap-3 rounded-xl bg-white/55 px-3 py-2.5">
              <span className="flex items-center gap-2 text-[12.5px] font-medium text-heading/60">
                <Icon className="h-4 w-4 text-primary" />
                {label}
              </span>
              <span className="text-right text-[13px] font-semibold text-heading">{value}</span>
            </li>
          ))}
        </ul>
        <Link href="/dashboard/student/attendance" className="btn btn-soft btn-sm mt-3 w-full">
          Go to attendance
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
    </DashboardCard>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export function StudentSettings() {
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
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  return (
    <DashboardReveal ready={data !== null || error !== null} className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      <div>
        <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">Settings</h1>
        <p className="mt-1 text-[13px] font-medium text-heading/55">Your contact details, password, notifications and attendance device.</p>
        <nav aria-label="Breadcrumb" className="mt-1.5">
          <ol className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <li><Link href="/dashboard/student" className="transition-colors hover:text-primary">Dashboard</Link></li>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <li aria-current="page" className="text-heading/70">Settings</li>
          </ol>
        </nav>
      </div>

      {error ? (
        <div className="flex flex-col items-center gap-3 py-12 text-center">
          <AlertTriangle className="h-6 w-6 text-primary" aria-hidden />
          <p role="alert" className="text-[14px] font-semibold text-heading">{error}</p>
          <button type="button" onClick={reload} className="btn btn-primary">Try again</button>
        </div>
      ) : !data ? (
        <div aria-busy="true" aria-label="Loading settings" className="flex flex-col gap-4">
          <div className="h-[150px] animate-pulse rounded-[22px] bg-white/50" />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-[300px] animate-pulse rounded-[22px] bg-white/50" />)}
          </div>
        </div>
      ) : (
        <>
          <div data-reveal-group>
            <IdentityCard profile={data.profile} passkey={data.passkey} />
          </div>
          <div data-reveal-group className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 xl:gap-5">
            <div className="flex flex-col gap-4 xl:gap-5">
              <ContactSection profile={data.profile} notify={notify} />
              <PasswordSection notify={notify} apiBase={API} />
            </div>
            <div className="flex flex-col gap-4 xl:gap-5">
              <DeviceSection passkey={data.passkey} attendance={data.attendance} notify={notify} onChanged={reload} />
              <NotificationSection initial={data.notifications} notify={notify} role="student" apiBase={API} />
            </div>
          </div>
        </>
      )}
      <Toast toast={toast} onDismiss={dismiss} />
    </DashboardReveal>
  );
}
