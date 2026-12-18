"use client";

// WardenPasskeyModals.tsx — accessible confirmation, action and history
// modals for the Warden Passkey Management dashboard. Reuses RoomModal.
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  IdCard,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  UserRound,
  XCircle,
} from "lucide-react";

import { RoomModal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import {
  AuthorizationOpenBadge,
  BackupEligibilityBadge,
  PasskeyStatusBadge,
} from "@/components/dashboard/content/warden/passkeys/PasskeyStatusBadge";
import {
  fetchPasskeyApi,
  formatAuditEventLabel,
  formatExpiryCountdown,
  formatPasskeyDateTime,
  resolveRowStatus,
  type AuthorizationView,
  type CredentialView,
  type PasskeyAvailability,
  type StudentPasskeyDetailResponse,
  type WardenStudentPasskeyRow,
} from "@/lib/passkey/client-types";
import { cn } from "@/lib/cn";

type NotifyFn = (type: "success" | "error", message: string) => void;

const INPUT_CLASS =
  "sa-student-action-btn w-full rounded-xl border border-slate-200/80 bg-white/85 px-3 py-2.5 text-[13px] font-medium text-heading " +
  "placeholder:text-heading/40 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30";

function StudentIdentityBanner({ student }: { student: WardenStudentPasskeyRow }) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white/75 p-3.5">
      <div className="flex items-start gap-2.5">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <UserRound className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold text-heading">{student.fullName}</p>
          <p className="truncate text-[12px] font-medium text-heading/55">{student.email}</p>
          <dl className="mt-2.5 grid grid-cols-2 gap-2 border-t border-heading/[0.06] pt-2.5 text-[12px]">
            <div className="min-w-0">
              <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-heading/45">
                Student ID
              </dt>
              <dd className="mt-0.5 truncate font-semibold text-heading">
                {student.registerNumber || "Not assigned"}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-heading/45">
                Hostel Room
              </dt>
              <dd className="mt-0.5 truncate font-semibold text-heading">
                {student.roomNumber
                  ? [student.hostelBlock, student.roomNumber].filter(Boolean).join(" · ")
                  : "Not allotted"}
              </dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 1. Authorize Passkey Registration Modal                            */
/* ------------------------------------------------------------------ */

export function AuthorizePasskeyModal({
  student,
  availability,
  onClose,
  onSuccess,
  notify,
}: {
  student: WardenStudentPasskeyRow;
  availability?: PasskeyAvailability | null;
  onClose: () => void;
  onSuccess: () => void;
  notify: NotifyFn;
}) {
  const previousStatus = resolveRowStatus(student);
  const purpose: "initial" | "recovery" =
    previousStatus === "revoked" || previousStatus === "rejected" ? "recovery" : "initial";
  const unavailable = availability !== undefined && availability !== null && !availability.available;

  const [idVerified, setIdVerified] = useState(false);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [authorizedResult, setAuthorizedResult] = useState<AuthorizationView | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!idVerified) {
      setError("Confirm that you physically verified the student's college ID before authorizing.");
      return;
    }

    setSubmitting(true);
    setError(null);

    const res = await fetchPasskeyApi<{ authorization: AuthorizationView }>(
      `/api/passkeys/manage/students/${student.id}/authorize`,
      {
        method: "POST",
        body: {
          purpose,
          idVerified: true,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      }
    );

    setSubmitting(false);

    if (!res.ok) {
      setError(res.message);
      notify("error", res.message);
      return;
    }

    setAuthorizedResult(res.data.authorization);
    notify(
      "success",
      `Passkey registration authorized for ${student.fullName} until ${formatPasskeyDateTime(res.data.authorization.expiresAt) ?? "expiry"}.`
    );
    onSuccess();
  }

  return (
    <RoomModal
      title={authorizedResult ? "Registration Authorized" : "Authorize Passkey Registration"}
      description={
        purpose === "recovery"
          ? "Open a single-use recovery window after verifying the student's college ID."
          : "Verify the student's physical college ID to open a 15-minute registration window."
      }
      icon={<IdCard className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      {authorizedResult ? (
        <div className="flex flex-col gap-3.5">
          <StudentIdentityBanner student={student} />

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/85 p-4 text-emerald-800">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
              <div>
                <p className="text-[13.5px] font-bold">Authorization Window Active</p>
                <p className="mt-1 text-[12.5px] font-medium text-emerald-700">
                  The student can now open the Passkey page on their phone and complete WebAuthn registration.
                </p>
              </div>
            </div>
            <dl className="mt-3 grid grid-cols-1 gap-2 border-t border-emerald-200/70 pt-3 text-[12px] sm:grid-cols-2">
              <div>
                <dt className="font-semibold uppercase tracking-wide text-emerald-700/70 text-[10.5px]">
                  Purpose
                </dt>
                <dd className="mt-0.5 font-semibold capitalize">{authorizedResult.purpose}</dd>
              </div>
              <div>
                <dt className="font-semibold uppercase tracking-wide text-emerald-700/70 text-[10.5px]">
                  Authorization Expires
                </dt>
                <dd className="mt-0.5 font-semibold">
                  {formatPasskeyDateTime(authorizedResult.expiresAt) ?? "In 15 minutes"}
                </dd>
              </div>
            </dl>
          </div>

          <button type="button" onClick={onClose} className="btn btn-primary w-full">
            Done
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <StudentIdentityBanner student={student} />

          {unavailable && (
            <div
              role="alert"
              className="rounded-2xl border border-amber-200 bg-amber-50/90 p-3.5 text-amber-900"
            >
              <p className="flex items-center gap-2 text-[12.5px] font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                Server Passkey Configuration Required
              </p>
              <p className="mt-1 text-[12px] font-medium text-amber-800">
                {availability?.message ||
                  "Passkeys are not configured on the server. Set WEBAUTHN_RP_ID and WEBAUTHN_ORIGIN and restart the app."}
              </p>
            </div>
          )}

          <div className="rounded-2xl border border-primary/20 bg-primary/[0.05] p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={idVerified}
                onChange={(e) => {
                  setIdVerified(e.target.checked);
                  setError(null);
                }}
                data-autofocus
                className="mt-0.5 h-4 w-4 rounded border-primary/40 text-primary focus:ring-primary/40"
              />
              <span className="text-[12.5px] font-semibold leading-snug text-heading">
                I confirm that I physically verified {student.fullName}&apos;s college ID card in person.
              </span>
            </label>
          </div>

          <div>
            <label htmlFor="auth-note" className="mb-1.5 block text-[12px] font-semibold text-heading">
              Verification Note <span className="font-normal text-heading/45">(optional)</span>
            </label>
            <input
              id="auth-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
              placeholder="e.g. College ID verified at warden office"
              className={INPUT_CLASS}
            />
          </div>

          <p className="text-[11.5px] font-medium text-heading/55">
            This grants a single-use authorization valid for 15 minutes. After the student registers their device, you will still review and approve it.
          </p>

          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-[12.5px] font-semibold text-red-600">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} disabled={submitting} className="btn btn-glass">
              Cancel
            </button>
            <button type="submit" disabled={submitting || !idVerified || unavailable} className="btn btn-primary">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              Confirm &amp; Authorize
            </button>
          </div>
        </form>
      )}
    </RoomModal>
  );
}

/* ------------------------------------------------------------------ */
/* 2. Authorize Device Replacement Modal                              */
/* ------------------------------------------------------------------ */

export function ReplaceDeviceModal({
  student,
  availability,
  onClose,
  onSuccess,
  notify,
}: {
  student: WardenStudentPasskeyRow;
  availability?: PasskeyAvailability | null;
  onClose: () => void;
  onSuccess: () => void;
  notify: NotifyFn;
}) {
  const activeCred = student.passkey.status !== "none" ? student.passkey : null;
  const unavailable = availability !== undefined && availability !== null && !availability.available;

  const [idVerified, setIdVerified] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultAuth, setResultAuth] = useState<AuthorizationView | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    if (!idVerified) {
      setError("Confirm that you physically verified the student's college ID card.");
      return;
    }
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3) {
      setError("Enter a replacement reason of at least 3 characters.");
      return;
    }

    setSubmitting(true);
    setError(null);

    const res = await fetchPasskeyApi<{ authorization: AuthorizationView }>(
      `/api/passkeys/manage/students/${student.id}/replace`,
      {
        method: "POST",
        body: {
          idVerified: true,
          reason: trimmedReason,
          ...(note.trim() ? { note: note.trim() } : {}),
        },
      }
    );

    setSubmitting(false);

    if (!res.ok) {
      setError(res.message);
      notify("error", res.message);
      return;
    }

    setResultAuth(res.data.authorization);
    notify("success", `Previous passkey revoked and replacement authorized for ${student.fullName}.`);
    onSuccess();
  }

  return (
    <RoomModal
      title={resultAuth ? "Device Replacement Authorized" : "Authorize Device Replacement"}
      description="Revokes the student's current passkey and opens a single-use replacement window."
      icon={<RefreshCw className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      {resultAuth ? (
        <div className="flex flex-col gap-3.5">
          <StudentIdentityBanner student={student} />

          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/85 p-4 text-emerald-800">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden />
              <div>
                <p className="text-[13.5px] font-bold">Previous Credential Revoked &amp; Window Open</p>
                <p className="mt-1 text-[12.5px] font-medium text-emerald-700">
                  The old device can no longer mark attendance. Ask the student to enroll their new device before the window expires.
                </p>
              </div>
            </div>
            <dl className="mt-3 grid grid-cols-1 gap-2 border-t border-emerald-200/70 pt-3 text-[12px] sm:grid-cols-2">
              <div>
                <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-emerald-700/70">
                  Purpose
                </dt>
                <dd className="mt-0.5 font-semibold">Replacement</dd>
              </div>
              <div>
                <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-emerald-700/70">
                  Authorization Expires
                </dt>
                <dd className="mt-0.5 font-semibold">
                  {formatPasskeyDateTime(resultAuth.expiresAt) ?? "In 15 minutes"}
                </dd>
              </div>
            </dl>
          </div>

          <button type="button" onClick={onClose} className="btn btn-primary w-full">
            Done
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
          <StudentIdentityBanner student={student} />

          {unavailable && (
            <div
              role="alert"
              className="rounded-2xl border border-amber-200 bg-amber-50/90 p-3.5 text-amber-900"
            >
              <p className="flex items-center gap-2 text-[12.5px] font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                Server Passkey Configuration Required
              </p>
              <p className="mt-1 text-[12px] font-medium text-amber-800">
                {availability?.message ||
                  "Passkeys are not configured on the server. Set WEBAUTHN_RP_ID and WEBAUTHN_ORIGIN and restart the app."}
              </p>
            </div>
          )}

          {activeCred && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-amber-900">
              <p className="flex items-center gap-2 text-[12.5px] font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
                Current Passkey Will Be Revoked Immediately
              </p>
              <p className="mt-1 text-[12px] font-medium text-amber-800/85">
                Device: <span className="font-semibold">{activeCred.label}</span>
                {activeCred.registeredAt ? ` · Registered ${formatPasskeyDateTime(activeCred.registeredAt)}` : ""}
              </p>
            </div>
          )}

          <div className="rounded-2xl border border-primary/20 bg-primary/[0.05] p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={idVerified}
                onChange={(e) => {
                  setIdVerified(e.target.checked);
                  setError(null);
                }}
                data-autofocus
                className="mt-0.5 h-4 w-4 rounded border-primary/40 text-primary focus:ring-primary/40"
              />
              <span className="text-[12.5px] font-semibold leading-snug text-heading">
                I confirm that I physically verified {student.fullName}&apos;s college ID card.
              </span>
            </label>
          </div>

          <div>
            <label htmlFor="replace-reason" className="mb-1.5 block text-[12px] font-semibold text-heading">
              Replacement Reason <span className="text-rose-500">*</span>
            </label>
            <input
              id="replace-reason"
              type="text"
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
              maxLength={300}
              required
              placeholder="e.g. Student lost previous phone / upgraded to new device"
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <label htmlFor="replace-note" className="mb-1.5 block text-[12px] font-semibold text-heading">
              Additional Note <span className="font-normal text-heading/45">(optional)</span>
            </label>
            <input
              id="replace-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
              placeholder="Optional note for audit trail"
              className={INPUT_CLASS}
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-[12.5px] font-semibold text-red-600">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} disabled={submitting} className="btn btn-glass">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !idVerified || reason.trim().length < 3 || unavailable}
              className="btn btn-primary"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Revoke &amp; Authorize Replacement
            </button>
          </div>
        </form>
      )}
    </RoomModal>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Approve Pending Credential Modal                                */
/* ------------------------------------------------------------------ */

export function ApproveCredentialModal({
  student,
  credential,
  onClose,
  onSuccess,
  notify,
}: {
  student: WardenStudentPasskeyRow;
  credential: CredentialView;
  onClose: () => void;
  onSuccess: () => void;
  notify: NotifyFn;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleApprove() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    const res = await fetchPasskeyApi<{ ok: true }>(
      `/api/passkeys/manage/credentials/${credential.id}/approve`,
      { method: "POST" }
    );

    setSubmitting(false);

    if (!res.ok) {
      setError(res.message);
      notify("error", res.message);
      return;
    }

    notify("success", `Approved passkey for ${student.fullName}.`);
    onSuccess();
    onClose();
  }

  return (
    <RoomModal
      title="Approve Pending Passkey"
      description="Confirm device details before activating this passkey for attendance."
      icon={<ShieldCheck className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3.5">
        <StudentIdentityBanner student={student} />

        <div className="rounded-2xl border border-slate-200/80 bg-white/75 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[13px] font-semibold text-heading">
              <Smartphone className="h-4 w-4 text-primary" aria-hidden />
              {credential.label}
            </span>
            <BackupEligibilityBadge credential={credential} />
          </div>
          <p className="mt-1.5 text-[12px] font-medium text-heading/55">
            Registered: {formatPasskeyDateTime(credential.registeredAt) ?? "Recently"}
          </p>
        </div>

        {credential.backupEligible && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/85 p-3.5 text-amber-900">
            <p className="flex items-center gap-2 text-[12.5px] font-bold">
              <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600" aria-hidden />
              Backup-Eligible Passkey Flagged
            </p>
            <p className="mt-1 text-[12px] font-medium text-amber-800/85">
              This device reported that its passkey may sync via cloud backup (common on iOS or Google Password Manager). Verify this matches the student&apos;s own phone before approving.
            </p>
          </div>
        )}

        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-[12.5px] font-semibold text-red-600">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={submitting} className="btn btn-glass">
            Cancel
          </button>
          <button
            type="button"
            data-autofocus
            onClick={handleApprove}
            disabled={submitting}
            className="btn btn-primary"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Approve Passkey
          </button>
        </div>
      </div>
    </RoomModal>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Reject / Revoke Credential Modal                                */
/* ------------------------------------------------------------------ */

export function CredentialReasonModal({
  mode,
  student,
  credential,
  onClose,
  onSuccess,
  notify,
}: {
  mode: "reject" | "revoke";
  student: WardenStudentPasskeyRow;
  credential: CredentialView;
  onClose: () => void;
  onSuccess: () => void;
  notify: NotifyFn;
}) {
  const isRevoke = mode === "revoke";
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setError("Please provide a reason (at least 3 characters).");
      return;
    }
    if (!confirmed) {
      setError(
        isRevoke
          ? "Please confirm that you want to revoke this passkey immediately."
          : "Please confirm that you want to reject this pending registration."
      );
      return;
    }

    setSubmitting(true);
    setError(null);

    const endpoint = isRevoke
      ? `/api/passkeys/manage/credentials/${credential.id}/revoke`
      : `/api/passkeys/manage/credentials/${credential.id}/reject`;

    const res = await fetchPasskeyApi<{ ok: true }>(endpoint, {
      method: "POST",
      body: { reason: trimmed },
    });

    setSubmitting(false);

    if (!res.ok) {
      setError(res.message);
      notify("error", res.message);
      return;
    }

    notify(
      "success",
      isRevoke
        ? `Revoked passkey for ${student.fullName}.`
        : `Rejected pending passkey for ${student.fullName}.`
    );
    onSuccess();
    onClose();
  }

  return (
    <RoomModal
      title={isRevoke ? "Revoke Passkey Credential" : "Reject Pending Passkey"}
      description={
        isRevoke
          ? "Immediately blocks this device from marking attendance. This cannot be undone."
          : "Rejects the pending registration and requires a fresh authorization to try again."
      }
      icon={isRevoke ? <ShieldOff className="h-[18px] w-[18px]" /> : <XCircle className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
        <StudentIdentityBanner student={student} />

        <div className="rounded-2xl border border-slate-200/80 bg-white/75 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-[13px] font-semibold text-heading">
              <Smartphone className="h-4 w-4 text-primary" aria-hidden />
              {credential.label}
            </span>
            <PasskeyStatusBadge status={credential.status} />
          </div>
          {credential.registeredAt && (
            <p className="mt-1 text-[12px] font-medium text-heading/55">
              Registered: {formatPasskeyDateTime(credential.registeredAt)}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="decision-reason" className="mb-1.5 block text-[12px] font-semibold text-heading">
            {isRevoke ? "Revocation Reason" : "Rejection Reason"} <span className="text-rose-500">*</span>
          </label>
          <textarea
            id="decision-reason"
            data-autofocus
            rows={3}
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
            maxLength={300}
            required
            placeholder={
              isRevoke
                ? "e.g. Student reported phone lost / compromised device"
                : "e.g. Registered on unauthorized shared device"
            }
            className={cn(INPUT_CLASS, "resize-none")}
          />
          <p className="mt-1 text-right text-[11px] font-medium text-heading/45">
            {reason.trim().length} / 300 characters (min 3)
          </p>
        </div>

        <div className="rounded-2xl border border-rose-200/80 bg-rose-50/75 p-3.5">
          <label className="flex cursor-pointer items-start gap-2.5">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => {
                setConfirmed(e.target.checked);
                setError(null);
              }}
              className="mt-0.5 h-4 w-4 rounded border-rose-300 text-rose-600 focus:ring-rose-400"
            />
            <span className="text-[12.5px] font-semibold leading-snug text-rose-800">
              {isRevoke
                ? `Confirm immediate revocation of ${student.fullName}'s passkey.`
                : `Confirm rejection of ${student.fullName}'s pending registration.`}
            </span>
          </label>
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-[12.5px] font-semibold text-red-600">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={submitting} className="btn btn-glass">
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || !confirmed || reason.trim().length < 3}
            className="btn btn-danger"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isRevoke ? (
              <ShieldOff className="h-4 w-4" />
            ) : (
              <XCircle className="h-4 w-4" />
            )}
            {isRevoke ? "Revoke Passkey" : "Reject Passkey"}
          </button>
        </div>
      </form>
    </RoomModal>
  );
}

/* ------------------------------------------------------------------ */
/* 5. Cancel Registration Authorization Modal                         */
/* ------------------------------------------------------------------ */

export function CancelAuthorizationModal({
  student,
  onClose,
  onSuccess,
  notify,
}: {
  student: WardenStudentPasskeyRow;
  onClose: () => void;
  onSuccess: () => void;
  notify: NotifyFn;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCancelAuth() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);

    const res = await fetchPasskeyApi<{ ok: true }>(
      `/api/passkeys/manage/students/${student.id}/cancel-authorization`,
      { method: "POST" }
    );

    setSubmitting(false);

    if (!res.ok) {
      setError(res.message);
      notify("error", res.message);
      return;
    }

    notify("success", `Cancelled registration authorization for ${student.fullName}.`);
    onSuccess();
    onClose();
  }

  return (
    <RoomModal
      title="Cancel Registration Authorization"
      description="Withdraws the student's open passkey registration window immediately."
      icon={<Clock className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3.5">
        <StudentIdentityBanner student={student} />

        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-3.5 text-amber-900">
          <p className="text-[12.5px] font-semibold">
            {student.fullName} currently has an open registration authorization
            {student.authorizationExpiresAt
              ? ` expiring ${formatPasskeyDateTime(student.authorizationExpiresAt)}.`
              : "."}
          </p>
          <p className="mt-1 text-[12px] font-medium text-amber-800/85">
            Cancelling will invalidate any unused registration challenge immediately.
          </p>
        </div>

        {error && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50/85 px-3 py-2 text-[12.5px] font-semibold text-red-600">
            {error}
          </p>
        )}

        <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} disabled={submitting} className="btn btn-glass">
            Keep Open
          </button>
          <button
            type="button"
            data-autofocus
            onClick={handleCancelAuth}
            disabled={submitting}
            className="btn btn-danger"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
            Cancel Authorization
          </button>
        </div>
      </div>
    </RoomModal>
  );
}

/* ------------------------------------------------------------------ */
/* 6. Student Passkey Detail & Registration History Modal             */
/* ------------------------------------------------------------------ */

export function StudentPasskeyDetailModal({
  student,
  onClose,
}: {
  student: WardenStudentPasskeyRow;
  onClose: () => void;
}) {
  const [detail, setDetail] = useState<StudentPasskeyDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      setLoading(true);
      setError(null);
      const res = await fetchPasskeyApi<StudentPasskeyDetailResponse>(
        `/api/passkeys/manage/students/${student.id}`,
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      setLoading(false);
      if (!res.ok) {
        if (res.code !== "ABORTED") setError(res.message);
        return;
      }
      setDetail(res.data);
    })();
    return () => controller.abort();
  }, [student.id, reloadTick]);

  return (
    <RoomModal
      title={student.fullName}
      description="Passkey credentials, open authorization and registration audit history."
      icon={<History className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3.5">
        <StudentIdentityBanner student={student} />

        {loading ? (
          <div aria-busy="true" className="flex flex-col gap-2.5 py-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-slate-200/60" />
            ))}
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-red-200 bg-red-50/70 p-4 text-center">
            <AlertTriangle className="h-5 w-5 text-red-500" aria-hidden />
            <p role="alert" className="text-[12.5px] font-semibold text-red-700">{error}</p>
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="btn btn-glass btn-sm"
            >
              Try again
            </button>
          </div>
        ) : detail ? (
          <>
            {detail.openAuthorization && (
              <section className="rounded-2xl border border-primary/25 bg-primary/[0.05] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <AuthorizationOpenBadge purpose={detail.openAuthorization.purpose} />
                  <span className="text-[11.5px] font-semibold text-primary">
                    {formatExpiryCountdown(detail.openAuthorization.expiresAt) ?? "Active"}
                  </span>
                </div>
                <dl className="mt-2.5 grid grid-cols-2 gap-2 text-[12px]">
                  <div>
                    <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-heading/45">
                      Authorized By
                    </dt>
                    <dd className="mt-0.5 font-semibold text-heading">
                      {detail.openAuthorization.authorizedByName || "Warden"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-heading/45">
                      Expires At
                    </dt>
                    <dd className="mt-0.5 font-semibold text-heading">
                      {formatPasskeyDateTime(detail.openAuthorization.expiresAt) ?? "—"}
                    </dd>
                  </div>
                </dl>
                {detail.openAuthorization.note && (
                  <p className="mt-2 text-[12px] font-medium text-heading/65">
                    Note: {detail.openAuthorization.note}
                  </p>
                )}
              </section>
            )}

            <section className="rounded-2xl border border-slate-200/80 bg-white/75 p-3.5">
              <h3 className="mb-2.5 text-[13px] font-semibold text-heading">
                Registered Credentials ({detail.credentials.length})
              </h3>
              {detail.credentials.length === 0 ? (
                <p className="text-[12.5px] font-medium text-heading/50">
                  No passkey credentials have been registered by this student yet.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {detail.credentials.map((cred) => (
                    <li
                      key={cred.id}
                      className="rounded-xl border border-slate-200/80 bg-white/85 p-3 text-[12px]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-semibold text-heading">
                          <Smartphone className="h-3.5 w-3.5 text-primary" aria-hidden />
                          {cred.label}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <BackupEligibilityBadge credential={cred} />
                          <PasskeyStatusBadge status={cred.status} />
                        </div>
                      </div>
                      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11.5px] text-heading/65">
                        <div>
                          <dt className="text-heading/45">Registered</dt>
                          <dd className="font-medium text-heading/80">
                            {formatPasskeyDateTime(cred.registeredAt) ?? "—"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-heading/45">Last Authentication</dt>
                          <dd className="font-medium text-heading/80">
                            {formatPasskeyDateTime(cred.lastUsedAt) ?? "Never"}
                          </dd>
                        </div>
                        {cred.approvedAt && (
                          <div className="col-span-2">
                            <dt className="text-heading/45">Approved</dt>
                            <dd className="font-medium text-emerald-700">
                              {formatPasskeyDateTime(cred.approvedAt)}
                              {cred.approvedByName ? ` by ${cred.approvedByName}` : ""}
                            </dd>
                          </div>
                        )}
                        {cred.rejectedAt && (
                          <div className="col-span-2">
                            <dt className="text-heading/45">Rejected</dt>
                            <dd className="font-medium text-rose-700">
                              {formatPasskeyDateTime(cred.rejectedAt)}
                              {cred.rejectedByName ? ` by ${cred.rejectedByName}` : ""}
                              {cred.rejectedReason ? ` — ${cred.rejectedReason}` : ""}
                            </dd>
                          </div>
                        )}
                        {cred.revokedAt && (
                          <div className="col-span-2">
                            <dt className="text-heading/45">Revoked</dt>
                            <dd className="font-medium text-red-700">
                              {formatPasskeyDateTime(cred.revokedAt)}
                              {cred.revokedByName ? ` by ${cred.revokedByName}` : ""}
                              {cred.revokedReason ? ` — ${cred.revokedReason}` : ""}
                            </dd>
                          </div>
                        )}
                      </dl>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-slate-200/80 bg-white/75 p-3.5">
              <h3 className="mb-2.5 text-[13px] font-semibold text-heading">
                Recent Audit Trail
              </h3>
              {detail.recentHistory.length === 0 ? (
                <p className="text-[12.5px] font-medium text-heading/50">
                  No passkey audit events recorded yet.
                </p>
              ) : (
                <ul className="flex flex-col divide-y divide-heading/[0.06]">
                  {detail.recentHistory.map((entry) => (
                    <li key={entry.id} className="py-2 first:pt-0 last:pb-0">
                      <div className="flex items-start justify-between gap-2 text-[12px]">
                        <span className="font-semibold text-heading">
                          {formatAuditEventLabel(entry.event)}
                        </span>
                        <span className="shrink-0 text-[11px] font-medium text-heading/45">
                          {formatPasskeyDateTime(entry.at) ?? "—"}
                        </span>
                      </div>
                      {(entry.actorName || entry.reason) && (
                        <p className="mt-0.5 text-[11.5px] font-medium text-heading/60">
                          {entry.actorName ? `By ${entry.actorName}` : ""}
                          {entry.actorName && entry.reason ? " · " : ""}
                          {entry.reason ? entry.reason : ""}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}

        <button type="button" onClick={onClose} className="btn btn-glass w-full">
          Close
        </button>
      </div>
    </RoomModal>
  );
}
