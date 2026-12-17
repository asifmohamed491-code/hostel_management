// lib/passkey/views.ts
//
// The ONLY shapes in which passkey data leaves the server through the client APIs. Mappers are
// allow-lists: a field is exposed only if it is named here. Deliberately never exposed:
//   • publicKey, credentialId (the WebAuthn identifier), signature counter, AAGUID, transports,
//     the raw User-Agent, challenge values, the registration-authorization id,
//   • audit-log IP addresses, User-Agents and free-form metadata.
// The `id` fields below are opaque database ids used only to address Warden actions.
import type { Types } from "mongoose";

type Id = Types.ObjectId | string;
const str = (value: Id | undefined | null): string | undefined => (value ? value.toString() : undefined);
const iso = (value: Date | undefined | null): string | undefined => (value ? new Date(value).toISOString() : undefined);

export type NameMap = Map<string, string>;

interface CredentialLike {
  _id: Id;
  status: string;
  label?: string;
  deviceType?: string;
  backupEligible?: boolean;
  backedUp?: boolean;
  flags?: string[];
  registeredAt?: Date;
  approvedBy?: Id;
  approvedAt?: Date;
  rejectedBy?: Id;
  rejectedAt?: Date;
  rejectedReason?: string;
  revokedBy?: Id;
  revokedAt?: Date;
  revokedReason?: string;
  lastUsedAt?: Date;
}

export function toCredentialView(credential: CredentialLike, names: NameMap = new Map()) {
  const name = (id: Id | undefined) => (id ? names.get(id.toString()) : undefined);
  return {
    id: credential._id.toString(),
    status: credential.status,
    label: credential.label ?? "Unknown device",
    backupEligible: Boolean(credential.backupEligible),
    backedUp: Boolean(credential.backedUp),
    flags: credential.flags ?? [],
    registeredAt: iso(credential.registeredAt),
    approvedAt: iso(credential.approvedAt),
    approvedByName: name(credential.approvedBy),
    rejectedAt: iso(credential.rejectedAt),
    rejectedReason: credential.rejectedReason,
    rejectedByName: name(credential.rejectedBy),
    revokedAt: iso(credential.revokedAt),
    revokedReason: credential.revokedReason,
    revokedByName: name(credential.revokedBy),
    lastUsedAt: iso(credential.lastUsedAt),
  };
}

interface AuthorizationLike {
  _id: Id;
  purpose: string;
  authorizedBy: Id;
  expiresAt: Date;
  createdAt?: Date;
  note?: string;
}

export function toAuthorizationView(authorization: AuthorizationLike, names: NameMap = new Map()) {
  return {
    purpose: authorization.purpose,
    authorizedByName: names.get(authorization.authorizedBy.toString()),
    authorizedAt: iso(authorization.createdAt),
    expiresAt: iso(authorization.expiresAt),
    note: authorization.note,
  };
}

interface AuditLike {
  _id: Id;
  event: string;
  student?: Id;
  actor?: Id;
  actorRole?: string;
  credential?: Id;
  reason?: string;
  createdAt: Date;
}

export function toAuditView(entry: AuditLike, names: NameMap = new Map()) {
  return {
    id: entry._id.toString(),
    event: entry.event,
    at: iso(entry.createdAt),
    studentId: str(entry.student),
    studentName: entry.student ? names.get(entry.student.toString()) : undefined,
    actorName: entry.actor ? names.get(entry.actor.toString()) : undefined,
    actorRole: entry.actorRole,
    // Opaque database id of the credential record (NOT the WebAuthn credential identifier).
    credentialRecordId: str(entry.credential),
    reason: entry.reason,
  };
}

interface StudentLike {
  _id: Id;
  fullName: string;
  email: string;
  registerNumber?: string;
  roomNumber?: string;
  hostelBlock?: string;
}

export function toStudentView(student: StudentLike) {
  return {
    id: student._id.toString(),
    fullName: student.fullName,
    email: student.email,
    registerNumber: student.registerNumber,
    roomNumber: student.roomNumber,
    hostelBlock: student.hostelBlock,
  };
}
