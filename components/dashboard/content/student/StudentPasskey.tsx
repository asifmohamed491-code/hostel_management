"use client";

// StudentPasskey.tsx — Student Passkey & Device Security page (/dashboard/student/passkey).
// Uses existing Stage 2 student APIs (/api/passkeys/me, /api/passkeys/register/options,
// /api/passkeys/register/verify) and @simplewebauthn/browser for native WebAuthn registration.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { browserSupportsWebAuthn, startRegistration } from "@simplewebauthn/browser";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  Fingerprint,
  HelpCircle,
  Hourglass,
  IdCard,
  Info,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  XCircle,
} from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { DashboardReveal } from "@/components/dashboard/motion/DashboardMotion";
import { PasskeyStatusBadge } from "@/components/dashboard/content/warden/passkeys/PasskeyStatusBadge";
import {
  describeWebAuthnError,
  fetchPasskeyApi,
  formatExpiryCountdown,
  formatPasskeyDate,
  formatPasskeyDateTime,
  type PasskeyAvailability,
  type StudentPasskeyStatus,
} from "@/lib/passkey/client-types";
import { cn } from "@/lib/cn";

function StatusSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading passkey status" className="flex flex-col gap-4">
      <div className="h-[180px] animate-pulse rounded-[22px] bg-white/55" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="h-[260px] animate-pulse rounded-[20px] bg-white/55" />
        <div className="h-[260px] animate-pulse rounded-[20px] bg-white/55" />
      </div>
    </div>
  );
}

export function StudentPasskey() {
  const [status, setStatus] = useState<StudentPasskeyStatus | null>(null);
  const [availability, setAvailability] = useState<PasskeyAvailability | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [justRegistered, setJustRegistered] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [webAuthnSupported] = useState<boolean>(() =>
    typeof window !== "undefined" ? browserSupportsWebAuthn() : true
  );

  const notify = useCallback((type: "success" | "error", message: string) => {
    setToast({ id: Date.now(), type, message });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);
  const refresh = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      setLoading(true);
      setError(null);
      const res = await fetchPasskeyApi<{
        passkey: StudentPasskeyStatus;
        availability?: PasskeyAvailability;
      }>("/api/passkeys/me", {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setLoading(false);
      if (!res.ok) {
        if (res.code !== "ABORTED") setError(res.message);
        return;
      }
      setStatus(res.data.passkey);
      if (res.data.availability) setAvailability(res.data.availability);
      setNowMs(Date.now());
    })();
    return () => controller.abort();
  }, [reloadKey]);

  // Refetch when the tab regains focus (e.g. student returns after visiting Warden).
  useEffect(() => {
    const onFocus = () => setReloadKey((k) => k + 1);
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  // Live 1-second countdown while an authorization window is open.
  useEffect(() => {
    if (!status?.registrationAuthorized || !status.authorizationExpiresAt) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [status?.registrationAuthorized, status?.authorizationExpiresAt]);

  const countdown = status?.registrationAuthorized
    ? formatExpiryCountdown(status.authorizationExpiresAt, nowMs)
    : null;
  const authWindowExpiredClient = countdown === "Expired";

  const passkeyAvailable = availability ? availability.available : true;

  const canRegister = Boolean(
    status &&
      passkeyAvailable &&
      status.enrollment === "none" &&
      status.registrationAuthorized &&
      !authWindowExpiredClient
  );

  async function handleRegisterPasskey() {
    if (registering) return;
    if (!browserSupportsWebAuthn()) {
      const msg =
        "This browser does not support WebAuthn passkeys. Open OASYS in a supported mobile browser (Chrome on Android or Safari on iOS).";
      setActionError(msg);
      notify("error", msg);
      return;
    }

    setRegistering(true);
    setActionError(null);
    setJustRegistered(false);

    try {
      const optionsRes = await fetchPasskeyApi<{
        challengeId: string;
        options: Parameters<typeof startRegistration>[0]["optionsJSON"];
      }>("/api/passkeys/register/options", {
        method: "POST",
        body: {},
      });

      if (!optionsRes.ok) {
        if (optionsRes.code === "NOT_AUTHORIZED") {
          refresh();
        }
        throw new Error(optionsRes.message);
      }

      let credentialResponse: Awaited<ReturnType<typeof startRegistration>>;
      try {
        credentialResponse = await startRegistration({
          optionsJSON: optionsRes.data.options,
        });
      } catch (webAuthnErr) {
        throw new Error(describeWebAuthnError(webAuthnErr));
      }

      const verifyRes = await fetchPasskeyApi<{ credential: unknown }>(
        "/api/passkeys/register/verify",
        {
          method: "POST",
          body: {
            challengeId: optionsRes.data.challengeId,
            response: credentialResponse,
          },
        }
      );

      if (!verifyRes.ok) {
        if (verifyRes.code === "NOT_AUTHORIZED") {
          refresh();
        }
        throw new Error(verifyRes.message);
      }

      setJustRegistered(true);
      notify("success", "Passkey registered successfully. Waiting for Warden approval.");
      refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not register passkey. Please try again.";
      setActionError(msg);
      notify("error", msg);
    } finally {
      setRegistering(false);
    }
  }

  const heroConfig = (() => {
    if (!status) return null;
    if (status.enrollment === "approved") {
      return {
        tone: "border-emerald-200/80 bg-gradient-to-br from-white/90 via-emerald-50/60 to-emerald-100/45",
        badgeTone: "bg-emerald-500 text-white",
        Icon: ShieldCheck,
        eyebrow: "Device Security Active",
        title: "Passkey Approved",
        subtitle:
          "Your registered device passkey is approved and active for hostel attendance.",
      };
    }
    if (status.enrollment === "pending_approval") {
      return {
        tone: "border-amber-200/80 bg-gradient-to-br from-white/90 via-amber-50/65 to-amber-100/45",
        badgeTone: "bg-amber-500 text-white",
        Icon: Hourglass,
        eyebrow: "Awaiting Review",
        title: "Pending Warden Approval",
        subtitle:
          "Your passkey was submitted successfully. Ask your Warden to approve this device before using it for attendance.",
      };
    }
    if (canRegister) {
      return {
        tone: "border-primary/30 bg-gradient-to-br from-white/95 via-[#F3EEFF]/90 to-[#E6DCFF]/80",
        badgeTone: "bg-primary text-white",
        Icon: Fingerprint,
        eyebrow:
          status.authorizationPurpose === "replacement"
            ? "Device Replacement Ready"
            : "Authorization Open",
        title:
          status.authorizationPurpose === "replacement"
            ? "Ready to Register Replacement Phone"
            : "Ready to Register Passkey",
        subtitle:
          "Your Warden has authorized registration. Complete biometric or device PIN verification on this phone before the window expires.",
      };
    }
    if (status.lastOutcome === "revoked") {
      return {
        tone: "border-red-200/80 bg-gradient-to-br from-white/90 via-rose-50/60 to-red-100/40",
        badgeTone: "bg-rose-500 text-white",
        Icon: ShieldOff,
        eyebrow: "Passkey Revoked",
        title: "Previous Passkey Revoked",
        subtitle:
          "Your previous passkey has been revoked. Visit your Warden with your college ID to authorize passkey registration.",
      };
    }
    if (status.lastOutcome === "rejected") {
      return {
        tone: "border-rose-200/80 bg-gradient-to-br from-white/90 via-rose-50/60 to-rose-100/40",
        badgeTone: "bg-rose-500 text-white",
        Icon: XCircle,
        eyebrow: "Registration Rejected",
        title: "Previous Registration Not Approved",
        subtitle:
          "Your previous passkey registration was rejected. Visit your Warden with your college ID to authorize passkey registration.",
      };
    }
    return {
      tone: "border-white/70 bg-gradient-to-br from-white/90 via-[#F3EEFF]/80 to-[#EAE2FD]/75",
      badgeTone: "bg-primary/90 text-white",
      Icon: KeyRound,
      eyebrow: "Not Enrolled",
      title: "No Passkey Registered",
      subtitle: "Visit your Warden with your college ID to authorize passkey registration.",
    };
  })();

  return (
    <DashboardReveal
      ready={!loading || status !== null || error !== null}
      className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5"
    >
      {/* Header + Breadcrumb */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">
            Passkey &amp; Device Security
          </h1>
          <p className="mt-1 text-[13px] font-medium text-heading/55">
            Bind your personal phone using your device&apos;s built-in fingerprint, Face ID or PIN.
          </p>
          <nav aria-label="Breadcrumb" className="mt-1.5">
            <ol className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
              <li>
                <Link href="/dashboard/student" className="transition-colors hover:text-primary">
                  Dashboard
                </Link>
              </li>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <li aria-current="page" className="text-heading/70">
                Passkey
              </li>
            </ol>
          </nav>
        </div>

        <button
          type="button"
          onClick={refresh}
          disabled={loading}
          className="btn btn-glass btn-sm self-start sm:self-auto"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          Refresh Status
        </button>
      </div>

      {!status && loading ? (
        <StatusSkeleton />
      ) : error && !status ? (
        <DashboardCard className="sa-dashboard-card sa-dashboard-card--pearl p-8">
          <div className="flex flex-col items-center gap-3 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <AlertTriangle className="h-6 w-6" aria-hidden />
            </span>
            <p role="alert" className="text-[14px] font-semibold text-heading">
              {error}
            </p>
            <button type="button" onClick={refresh} className="btn btn-primary btn-sm">
              Try again
            </button>
          </div>
        </DashboardCard>
      ) : status && heroConfig ? (
        <>
          {/* Status Hero Banner */}
          <div data-reveal-group>
            <section
              className={cn(
                "sa-dashboard-card relative overflow-hidden rounded-[22px] border p-5 backdrop-blur-[30px] sm:p-6",
                heroConfig.tone
              )}
            >
              <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-4">
                  <span
                    className={cn(
                      "flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl shadow-md",
                      heroConfig.badgeTone
                    )}
                  >
                    <heroConfig.Icon className="h-7 w-7" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary/75">
                        {heroConfig.eyebrow}
                      </p>
                      <PasskeyStatusBadge
                        status={
                          status.enrollment !== "none"
                            ? status.enrollment
                            : status.lastOutcome ?? "none"
                        }
                      />
                    </div>
                    <h2 className="mt-1 text-[19px] font-bold text-heading sm:text-[22px]">
                      {heroConfig.title}
                    </h2>
                    <p className="mt-1 max-w-2xl text-[13px] font-medium leading-relaxed text-heading/65">
                      {heroConfig.subtitle}
                    </p>
                  </div>
                </div>

                {canRegister && (
                  <button
                    type="button"
                    onClick={handleRegisterPasskey}
                    disabled={registering || !webAuthnSupported}
                    className="btn btn-primary btn-lg shrink-0 self-start sm:self-center"
                  >
                    {registering ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Fingerprint className="h-4 w-4" />
                    )}
                    {registering ? "Waiting for device..." : "Register Passkey"}
                  </button>
                )}
              </div>

              {/* Authorization Expiry Strip */}
              {status.enrollment === "none" && status.registrationAuthorized && (
                <div
                  className={cn(
                    "mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-[12.5px]",
                    authWindowExpiredClient
                      ? "border-rose-200 bg-rose-50/85 text-rose-700"
                      : "border-primary/20 bg-white/75 text-heading"
                  )}
                >
                  <span className="flex items-center gap-2 font-semibold">
                    <Clock className="h-4 w-4 text-primary" aria-hidden />
                    {authWindowExpiredClient
                      ? "Your registration authorization window has expired."
                      : `Authorization open until ${formatPasskeyDateTime(status.authorizationExpiresAt) ?? "expiry"}`}
                  </span>
                  {countdown && (
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-[11.5px] font-bold",
                        authWindowExpiredClient
                          ? "bg-rose-100 text-rose-700"
                          : "bg-primary/10 text-primary"
                      )}
                    >
                      {countdown}
                    </span>
                  )}
                </div>
              )}

              {/* Success Confirmation Banner */}
              {justRegistered && status.enrollment === "pending_approval" && (
                <div
                  role="status"
                  className="mt-4 flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-[13px] font-semibold text-emerald-800"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                  <span>
                    Passkey registered on this device! Your credential is now in{" "}
                    <span className="font-bold">Pending Warden Approval</span> status.
                  </span>
                </div>
              )}

              {/* Passkey Service Unavailable Notice */}
              {!passkeyAvailable && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-[12.5px] font-semibold text-amber-800"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                  <span>
                    {availability?.message || "Passkeys are not available right now. Please contact the Warden."}
                  </span>
                </div>
              )}

              {/* WebAuthn Browser Unsupported Warning */}
              {!webAuthnSupported && canRegister && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-[12.5px] font-semibold text-amber-800"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                  <span>
                    This browser does not support WebAuthn passkeys. Open this page in Chrome (Android) or Safari (iOS) on your personal phone.
                  </span>
                </div>
              )}

              {/* Action Error Banner */}
              {actionError && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50/90 px-4 py-3 text-[12.5px] font-semibold text-red-700"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden />
                  <span>{actionError}</span>
                </div>
              )}
            </section>
          </div>

          {/* Two-Column Detail Grid */}
          <div data-reveal-group className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 xl:gap-5">
            {/* Left Column: Current Credential & Registration Instructions */}
            <div className="flex flex-col gap-4 xl:gap-5">
              <DashboardCard
                title="Passkey Status & Device"
                subtitle="Current enrollment and Warden authorization state"
                icon={<Smartphone className="h-[18px] w-[18px]" />}
                className="sa-dashboard-card sa-dashboard-card--pearl"
                bodyClassName="px-[15px] py-4 sm:px-[19px] sm:py-5 flex flex-col gap-3.5"
              >
                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200/80 bg-white/70 px-3.5 py-2.5">
                    <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-heading/45">
                      Registration Status
                    </dt>
                    <dd className="mt-1">
                      <PasskeyStatusBadge
                        status={
                          status.enrollment !== "none"
                            ? status.enrollment
                            : status.lastOutcome ?? "none"
                        }
                      />
                    </dd>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-white/70 px-3.5 py-2.5">
                    <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-heading/45">
                      Warden Authorization
                    </dt>
                    <dd className="mt-1 text-[13px] font-semibold text-heading">
                      {status.enrollment !== "none"
                        ? "Completed"
                        : canRegister
                          ? "Available now"
                          : "Not authorized"}
                    </dd>
                  </div>
                </dl>

                {status.device ? (
                  <div className="rounded-2xl border border-slate-200/80 bg-white/75 p-3.5">
                    <p className="mb-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-heading/45">
                      Enrolled Device Details
                    </p>
                    <dl className="grid grid-cols-1 gap-2.5 text-[12.5px] sm:grid-cols-2">
                      <div>
                        <dt className="text-heading/45 font-medium">Device</dt>
                        <dd className="mt-0.5 font-semibold text-heading">{status.device.label}</dd>
                      </div>
                      <div>
                        <dt className="text-heading/45 font-medium">Registered On</dt>
                        <dd className="mt-0.5 font-semibold text-heading">
                          {formatPasskeyDateTime(status.device.registeredAt) ?? "—"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-heading/45 font-medium">Approval Status</dt>
                        <dd className="mt-0.5 font-semibold text-heading">
                          {status.enrollment === "approved"
                            ? `Approved (${formatPasskeyDate(status.device.approvedAt) ?? "Active"})`
                            : "Pending Warden review"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-heading/45 font-medium">Last Used</dt>
                        <dd className="mt-0.5 font-semibold text-heading">
                          {formatPasskeyDateTime(status.device.lastUsedAt) ?? "Not used yet"}
                        </dd>
                      </div>
                    </dl>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200/80 bg-white/70 p-3.5">
                    <div className="flex items-start gap-2.5">
                      <IdCard className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                      <p className="text-[12.5px] font-medium leading-relaxed text-heading/70">
                        {canRegister
                          ? "Tap Register Passkey above and verify your fingerprint, Face ID or screen lock PIN on this phone."
                          : "Visit your Warden with your college ID to authorize passkey registration."}
                      </p>
                    </div>
                  </div>
                )}

                {status.enrollment === "none" && status.lastOutcome === "rejected" && status.previousCredential && (
                  <div className="rounded-2xl border border-rose-200/80 bg-rose-50/75 p-3.5 text-[12.5px] text-rose-800">
                    <p className="font-bold">Previous Attempt Rejected</p>
                    <p className="mt-0.5 font-medium">
                      Device: {status.previousCredential.label}
                      {status.previousCredential.rejectedReason
                        ? ` · Reason: ${status.previousCredential.rejectedReason}`
                        : ""}
                    </p>
                  </div>
                )}
              </DashboardCard>

              <DashboardCard
                title="How Passkey Registration Works"
                subtitle="Supervised enrollment using your device's built-in screen lock"
                icon={<Info className="h-[18px] w-[18px]" />}
                className="sa-dashboard-card sa-dashboard-card--lilac"
                bodyClassName="px-[15px] py-4 sm:px-[19px] sm:py-5"
              >
                <ol className="flex flex-col gap-3 text-[12.5px]">
                  {[
                    {
                      step: "1",
                      title: "Verify College ID with Warden",
                      desc: "Visit your Warden with your physical college ID. The Warden opens a 15-minute registration window for your account.",
                    },
                    {
                      step: "2",
                      title: "Register on Your Personal Phone",
                      desc: "Return to this page and tap Register Passkey. Your phone uses WebAuthn with fingerprint, Face ID or device PIN — biometrics never leave your phone.",
                    },
                    {
                      step: "3",
                      title: "Warden Approval",
                      desc: "After registration, your passkey enters Pending Approval until the Warden approves your device for attendance.",
                    },
                  ].map((item) => (
                    <li
                      key={item.step}
                      className="flex items-start gap-3 rounded-2xl border border-white/70 bg-white/65 p-3"
                    >
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[12px] font-bold text-primary">
                        {item.step}
                      </span>
                      <div>
                        <p className="font-semibold text-heading">{item.title}</p>
                        <p className="mt-0.5 font-medium leading-relaxed text-heading/60">
                          {item.desc}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </DashboardCard>
            </div>

            {/* Right Column: Lost or Changed Phone Replacement Flow */}
            <div className="flex flex-col gap-4 xl:gap-5">
              <DashboardCard
                title="Lost or Changed Your Phone?"
                subtitle="Supervised device replacement policy"
                icon={<HelpCircle className="h-[18px] w-[18px]" />}
                className="sa-dashboard-card sa-dashboard-card--mist"
                bodyClassName="px-[15px] py-4 sm:px-[19px] sm:py-5 flex flex-col gap-3.5"
              >
                <div className="rounded-2xl border border-slate-200/80 bg-white/75 p-3.5">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                    <div className="text-[12.5px] font-medium leading-relaxed text-heading/70">
                      <p className="font-semibold text-heading">
                        Self-service replacement is disabled for security
                      </p>
                      <p className="mt-1">
                        If your phone was lost, stolen, reset, or replaced, visit your Warden in person with your college ID card. The Warden will revoke your previous passkey and open a single-use replacement authorization.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Replacement Progression Status (Previous Revoked + New Pending / Open Auth) */}
                {status.previousCredential?.status === "revoked" && (
                  <div className="rounded-2xl border border-amber-200/80 bg-amber-50/75 p-3.5">
                    <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-amber-800/80">
                      Replacement Status
                    </p>
                    <div className="flex flex-col gap-2 text-[12px]">
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-heading">
                            Previous Device: {status.previousCredential.label}
                          </p>
                          <p className="text-[11.5px] font-medium text-heading/55">
                            {status.previousCredential.revokedAt
                              ? `Revoked ${formatPasskeyDateTime(status.previousCredential.revokedAt)}`
                              : "Revoked"}
                            {status.previousCredential.revokedReason
                              ? ` · ${status.previousCredential.revokedReason}`
                              : ""}
                          </p>
                        </div>
                        <PasskeyStatusBadge status="revoked" />
                      </div>

                      {status.enrollment === "pending_approval" && status.device && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2">
                          <div className="min-w-0">
                            <p className="font-semibold text-heading">
                              New Device: {status.device.label}
                            </p>
                            <p className="text-[11.5px] font-medium text-heading/55">
                              Registered {formatPasskeyDateTime(status.device.registeredAt)}
                            </p>
                          </div>
                          <PasskeyStatusBadge status="pending_approval" />
                        </div>
                      )}

                      {status.enrollment === "none" && canRegister && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 px-3 py-2">
                          <p className="font-semibold text-primary">
                            Replacement authorization active — tap Register Passkey above to enroll your new phone.
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <ul className="flex flex-col gap-2 text-[12px] font-medium text-heading/65">
                  <li className="flex items-start gap-2 rounded-xl bg-white/60 px-3 py-2.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                    <span>
                      Your old device is permanently revoked immediately so nobody else can use it.
                    </span>
                  </li>
                  <li className="flex items-start gap-2 rounded-xl bg-white/60 px-3 py-2.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                    <span>
                      Once you enroll your new phone, it waits in Pending Warden Approval until approved.
                    </span>
                  </li>
                </ul>

                <Link href="/dashboard/student/attendance" className="btn btn-soft btn-sm w-full">
                  Go to Mark Attendance
                  <ChevronRight className="h-4 w-4" />
                </Link>
              </DashboardCard>
            </div>
          </div>
        </>
      ) : null}

      <Toast toast={toast} onDismiss={dismissToast} />
    </DashboardReveal>
  );
}
