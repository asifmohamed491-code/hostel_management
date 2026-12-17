// lib/passkey/audit.ts
//
// Writes PasskeyAuditLog entries. Inputs are sanitised: strings are length-capped, only primitive
// metadata is kept, and anything that looks like a secret (challenge, signature, public key,
// assertion, attestation, token, password) is dropped by key name, so the log can never become a
// place where credentials leak.
//
// recordAudit() is best-effort by default (it never throws and never changes the outcome of the
// request it describes - the same approach as lib/qr-scan-events.ts). Pass { strict: true } where
// the history entry is itself part of the operation.
import mongoose, { type Types } from "mongoose";
import { PasskeyAuditLog, PASSKEY_AUDIT_EVENTS, type PasskeyAuditEvent } from "@/models/PasskeyAuditLog";

type IdLike = string | Types.ObjectId | null | undefined;
type MetaValue = string | number | boolean | null;

export interface AuditInput {
  event: PasskeyAuditEvent;
  student?: IdLike;
  actor?: IdLike;
  actorRole?: "student" | "warden" | "super_admin" | "system";
  credential?: IdLike;
  attendanceSession?: IdLike;
  reason?: string;
  meta?: Record<string, unknown>;
  ip?: string;
  userAgent?: string;
}

const SECRET_KEY_RE = /challenge|signature|public.?key|assertion|attestation|authenticatordata|clientdata|password|token|secret|cookie/i;
const META_KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const MAX_META_KEYS = 20;
const MAX_META_STRING = 200;

function cap(value: unknown, max: number): string | undefined {
  return typeof value === "string" && value.length > 0 ? value.slice(0, max) : undefined;
}

function toObjectId(value: IdLike): Types.ObjectId | undefined {
  if (!value) return undefined;
  const text = typeof value === "string" ? value : value.toString();
  return mongoose.isValidObjectId(text) ? new mongoose.Types.ObjectId(text) : undefined;
}

export function sanitizeAuditMeta(meta: Record<string, unknown> | undefined): Record<string, MetaValue> | undefined {
  if (!meta) return undefined;
  const clean: Record<string, MetaValue> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (Object.keys(clean).length >= MAX_META_KEYS) break;
    if (!META_KEY_RE.test(key) || SECRET_KEY_RE.test(key)) continue;
    if (typeof value === "string") clean[key] = value.slice(0, MAX_META_STRING);
    else if (typeof value === "number" && Number.isFinite(value)) clean[key] = value;
    else if (typeof value === "boolean" || value === null) clean[key] = value;
  }
  return Object.keys(clean).length ? clean : undefined;
}

export function sanitizeAuditInput(input: AuditInput): Record<string, unknown> {
  if (!PASSKEY_AUDIT_EVENTS.includes(input.event)) {
    throw new TypeError("Unknown passkey audit event.");
  }
  const doc: Record<string, unknown> = { event: input.event };

  const student = toObjectId(input.student);
  const actor = toObjectId(input.actor);
  const credential = toObjectId(input.credential);
  const attendanceSession = toObjectId(input.attendanceSession);
  if (student) doc.student = student;
  if (actor) doc.actor = actor;
  if (credential) doc.credential = credential;
  if (attendanceSession) doc.attendanceSession = attendanceSession;
  if (input.actorRole) doc.actorRole = input.actorRole;

  const reason = cap(input.reason, 300);
  if (reason) doc.reason = reason;
  const meta = sanitizeAuditMeta(input.meta);
  if (meta) doc.meta = meta;
  const ip = cap(input.ip, 64);
  if (ip) doc.ip = ip;
  const userAgent = cap(input.userAgent, 400);
  if (userAgent) doc.userAgent = userAgent;
  return doc;
}

/** Returns true when the entry was written. Never throws unless `strict` is set. */
export async function recordAudit(input: AuditInput, options: { strict?: boolean } = {}): Promise<boolean> {
  try {
    await PasskeyAuditLog.create(sanitizeAuditInput(input));
    return true;
  } catch (error) {
    if (options.strict) throw error;
    console.error("Failed to write passkey audit log:", error);
    return false;
  }
}
