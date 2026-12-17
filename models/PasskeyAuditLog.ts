// models/PasskeyAuditLog.ts
//
// Append-only history of passkey events (authorizations, registrations, approvals, revocations,
// attendance verification outcomes). Used for the Warden's "registration and revocation history"
// and for incident review. It never stores challenges, signatures, assertions, public keys or any
// biometric data (see lib/passkey/audit.ts, which strips them).
import { Schema, model, models, type Model, type Document, type Types } from "mongoose";

export const PASSKEY_AUDIT_EVENTS = [
  "authorization_created",
  "authorization_cancelled",
  "registration_started",
  "registration_completed",
  "registration_failed",
  "credential_approved",
  "credential_rejected",
  "credential_revoked",
  "replacement_authorized",
  "attendance_challenge_issued",
  "attendance_verified",
  "attendance_rejected",
  "counter_regression",
  "backup_flagged",
  "rate_limited",
] as const;

export type PasskeyAuditEvent = (typeof PASSKEY_AUDIT_EVENTS)[number];

export interface IPasskeyAuditLog extends Document {
  event: PasskeyAuditEvent;
  student?: Types.ObjectId;
  actor?: Types.ObjectId;
  actorRole?: "student" | "warden" | "super_admin" | "system";
  credential?: Types.ObjectId;
  attendanceSession?: Types.ObjectId;
  reason?: string;
  meta?: Record<string, string | number | boolean | null>;
  ip?: string;
  userAgent?: string;
  createdAt: Date;
}

const passkeyAuditLogSchema = new Schema<IPasskeyAuditLog>(
  {
    event: { type: String, enum: PASSKEY_AUDIT_EVENTS, required: true },
    student: { type: Schema.Types.ObjectId, ref: "User" },
    actor: { type: Schema.Types.ObjectId, ref: "User" },
    actorRole: { type: String, enum: ["student", "warden", "super_admin", "system"] },
    credential: { type: Schema.Types.ObjectId, ref: "PasskeyCredential" },
    attendanceSession: { type: Schema.Types.ObjectId, ref: "AttendanceSession" },
    reason: { type: String, maxlength: 300 },
    meta: { type: Schema.Types.Mixed },
    ip: { type: String, maxlength: 64 },
    userAgent: { type: String, maxlength: 400 },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false }
);

passkeyAuditLogSchema.index({ student: 1, createdAt: -1 });
passkeyAuditLogSchema.index({ credential: 1, createdAt: -1 });
passkeyAuditLogSchema.index({ event: 1, createdAt: -1 });

export const PasskeyAuditLog: Model<IPasskeyAuditLog> =
  (models.PasskeyAuditLog as Model<IPasskeyAuditLog>) ||
  model<IPasskeyAuditLog>("PasskeyAuditLog", passkeyAuditLogSchema);

export default PasskeyAuditLog;
