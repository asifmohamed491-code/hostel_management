// lib/passkey/client-types.ts
//
// Shared client-safe TypeScript types, API helper and formatting utilities for
// Stage 4 Student Passkey UI and Warden Passkey Management UI.
// Contains zero sensitive WebAuthn keys, challenges or raw credential IDs.

export type CredentialStatusValue = "pending_approval" | "approved" | "rejected" | "revoked";
export type OverviewStatusValue = CredentialStatusValue | "none";
export type OverviewFilter =
  | "all"
  | "approved"
  | "pending"
  | "not_enrolled"
  | "authorized"
  | "revoked"
  | "rejected";
export type HistoryCategory = "all" | "registration" | "revocation" | "attendance";

export interface CredentialView {
  id: string;
  status: CredentialStatusValue;
  label: string;
  backupEligible: boolean;
  backedUp: boolean;
  flags: string[];
  registeredAt?: string;
  approvedAt?: string;
  approvedByName?: string;
  rejectedAt?: string;
  rejectedReason?: string;
  rejectedByName?: string;
  revokedAt?: string;
  revokedReason?: string;
  revokedByName?: string;
  lastUsedAt?: string;
}

export interface AuthorizationView {
  purpose: "initial" | "recovery" | "replacement";
  authorizedByName?: string;
  authorizedAt?: string;
  expiresAt?: string;
  note?: string;
}

export interface StudentIdentityView {
  id: string;
  fullName: string;
  email: string;
  registerNumber?: string;
  roomNumber?: string;
  hostelBlock?: string;
}

export interface WardenStudentPasskeyRow extends StudentIdentityView {
  passkey: CredentialView | { status: "none" };
  lastCredential?: CredentialView;
  registrationOpen: boolean;
  authorizationPurpose?: "initial" | "recovery" | "replacement";
  authorizationExpiresAt?: string;
}

export interface PasskeyOverviewSummary {
  totalStudents: number;
  approved: number;
  pending: number;
  notEnrolled: number;
  revoked: number;
}

export interface PasskeyAvailability {
  available: boolean;
  enforcement: "off" | "enrolled" | "all";
  backupPolicy: "off" | "flag" | "enforce";
  code?: "PASSKEY_NOT_CONFIGURED";
  message?: string;
}

export interface PasskeyOverviewResponse {
  page: number;
  limit: number;
  total: number;
  summary: PasskeyOverviewSummary;
  students: WardenStudentPasskeyRow[];
  availability?: PasskeyAvailability;
}

export interface PasskeyAuditEntryView {
  id: string;
  event: string;
  at?: string;
  studentId?: string;
  studentName?: string;
  actorName?: string;
  actorRole?: string;
  credentialRecordId?: string;
  reason?: string;
}

export interface StudentPasskeyDetailResponse {
  student: StudentIdentityView;
  credentials: CredentialView[];
  openAuthorization: AuthorizationView | null;
  recentHistory: PasskeyAuditEntryView[];
}

export interface PasskeyHistoryResponse {
  page: number;
  limit: number;
  total: number;
  entries: PasskeyAuditEntryView[];
}

export interface StudentPasskeyStatus {
  enrollment: "none" | "pending_approval" | "approved";
  device?: {
    label: string;
    registeredAt: string;
    approvedAt?: string;
    lastUsedAt?: string;
  };
  registrationAuthorized: boolean;
  authorizationPurpose?: "initial" | "recovery" | "replacement";
  authorizationExpiresAt?: string;
  lastOutcome?: "rejected" | "revoked";
  previousCredential?: {
    status: "rejected" | "revoked";
    label: string;
    registeredAt: string;
    revokedAt?: string;
    revokedReason?: string;
    rejectedAt?: string;
    rejectedReason?: string;
  };
}

export type PasskeyApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code?: string; message: string };

/** Uniform JSON fetch helper for passkey endpoints with no-store caching and error normalization. */
export async function fetchPasskeyApi<T>(
  url: string,
  options: {
    method?: "GET" | "POST";
    body?: unknown;
    signal?: AbortSignal;
  } = {}
): Promise<PasskeyApiResult<T>> {
  try {
    const method = options.method ?? "GET";
    const res = await fetch(url, {
      method,
      credentials: "include",
      cache: "no-store",
      signal: options.signal,
      headers: bodyHeaders(method, options.body),
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const payload = await res.json().catch(() => null);
    if (res.ok) {
      return { ok: true, data: payload as T };
    }
    const message =
      (payload && typeof payload.message === "string" && payload.message) ||
      (res.status === 429
        ? "Too many requests. Please wait a moment and try again."
        : res.status === 401
          ? "Your session expired. Please sign in again."
          : res.status === 403
            ? "You do not have permission to perform this action."
            : "Something went wrong. Please try again.");
    const code = payload && typeof payload.code === "string" ? payload.code : undefined;
    return { ok: false, status: res.status, code, message };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return { ok: false, status: 0, code: "ABORTED", message: "Request cancelled." };
    }
    return { ok: false, status: 0, code: "NETWORK_ERROR", message: "Network error. Please check your connection and try again." };
  }
}

function bodyHeaders(method: string, body: unknown): HeadersInit | undefined {
  if (method === "GET" || body === undefined) return undefined;
  return { "Content-Type": "application/json" };
}

/** Translates browser WebAuthn DOMException names into plain, safe student instructions. */
export function describeWebAuthnError(
  err: unknown,
  mode: "registration" | "authentication" = "registration"
): string {
  const isAuth = mode === "authentication";
  if (!(err instanceof Error)) {
    return isAuth
      ? "Could not verify your passkey. Please try again."
      : "Could not complete passkey registration. Please try again.";
  }
  switch (err.name) {
    case "NotAllowedError":
      return isAuth
        ? "Passkey verification was cancelled or timed out. Tap Verify with Passkey to try again."
        : "Passkey registration was cancelled or timed out. No passkey was saved.";
    case "InvalidStateError":
      return isAuth
        ? "No matching passkey was found on this device for your account."
        : "A passkey for this account already exists on this device.";
    case "SecurityError":
      return "Passkeys require a secure HTTPS connection matching the hostel portal domain.";
    case "NotSupportedError":
    case "ConstraintError":
      return "This browser or device does not support platform biometric or PIN passkeys.";
    case "AbortError":
      return isAuth
        ? "Passkey verification was interrupted. Please try again."
        : "Passkey registration was interrupted. Please try again.";
    default:
      return (
        err.message ||
        (isAuth
          ? "Could not verify your passkey. Please try again."
          : "Could not complete passkey registration. Please try again.")
      );
  }
}

export function formatPasskeyDate(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function formatPasskeyDateTime(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatExpiryCountdown(expiresAtIso?: string | null, nowMs = Date.now()): string | null {
  if (!expiresAtIso) return null;
  const target = new Date(expiresAtIso).getTime();
  if (Number.isNaN(target)) return null;
  const diffSec = Math.floor((target - nowMs) / 1000);
  if (diffSec <= 0) return "Expired";
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s remaining`;
}

const AUDIT_EVENT_LABELS: Record<string, string> = {
  authorization_created: "Registration authorized",
  authorization_cancelled: "Authorization cancelled",
  replacement_authorized: "Device replacement authorized",
  registration_started: "Registration started",
  registration_completed: "Passkey registered (pending approval)",
  registration_failed: "Registration attempt failed",
  credential_approved: "Passkey approved",
  credential_rejected: "Passkey rejected",
  credential_revoked: "Passkey revoked",
  backup_flagged: "Backup-eligible device flagged",
  attendance_challenge_issued: "Attendance challenge issued",
  attendance_verified: "Attendance passkey verified",
  attendance_rejected: "Attendance passkey rejected",
  counter_regression: "Signature counter regression detected",
  rate_limited: "Rate limit triggered",
};

export function formatAuditEventLabel(event: string): string {
  return AUDIT_EVENT_LABELS[event] ?? event.replace(/_/g, " ");
}

/** Resolves the effective display status for a Warden student overview row. */
export function resolveRowStatus(row: WardenStudentPasskeyRow): OverviewStatusValue {
  if (row.passkey.status !== "none") {
    return row.passkey.status;
  }
  if (row.lastCredential) {
    return row.lastCredential.status;
  }
  return "none";
}

/** Returns the most relevant credential record (active if present, else latest inactive). */
export function resolveDisplayCredential(row: WardenStudentPasskeyRow): CredentialView | null {
  if (row.passkey.status !== "none") {
    return row.passkey;
  }
  return row.lastCredential ?? null;
}
