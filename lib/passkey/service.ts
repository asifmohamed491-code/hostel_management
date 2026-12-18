// lib/passkey/service.ts
//
// Business logic for supervised passkey registration and Warden management. Route handlers are
// thin wrappers around these functions, which is also what the tests drive directly.
//
// Security properties (each is covered by tests/passkey/service.test.ts):
//   • A registration needs an OPEN Warden authorization: student-specific, 15 minutes, single use.
//     It is claimed with an atomic compare-and-set, so it can never register two credentials.
//   • The authorization step records "college ID verified" and who verified it.
//   • Nobody can act on their own record (assertNotSelf) - on top of the role checks in the routes.
//   • A student holds at most ONE active (pending/approved) credential - database unique index.
//     Replacement therefore revokes the old credential first, in the same Warden action.
//   • Every state change is a compare-and-set on `status`, so concurrent Warden actions and
//     authentications cannot produce an impossible state, and a revoked credential can never be
//     approved again or record an assertion (see credential-store.applyVerifiedAssertion).
//   • Grants of power (authorize, approve) are audited STRICTLY: if the audit entry cannot be
//     written the grant is undone. Restrictive actions (revoke, reject, cancel) are audited on a
//     best-effort basis so a logging problem can never prevent a revocation.
import type { FilterQuery, Types } from "mongoose";
import { User, type UserRole } from "@/models/User";
import { PasskeyCredential } from "@/models/PasskeyCredential";
import { PasskeyRegistrationAuthorization } from "@/models/PasskeyRegistrationAuthorization";
import { PasskeyChallenge } from "@/models/PasskeyChallenge";
import { PasskeyAuditLog, type PasskeyAuditEvent } from "@/models/PasskeyAuditLog";
import { PasskeyServiceError } from "@/lib/passkey/errors";
import {
  PASSKEY_RATE_LIMITS,
  PasskeyConfigError,
  REGISTRATION_AUTHORIZATION_TTL_MS,
  configErrorMessageForRole,
  getBackupPolicy,
  getPasskeyEnforcement,
  getWebAuthnConfig,
} from "@/lib/passkey/config";
import { createChallenge, consumeChallenge } from "@/lib/passkey/challenges";
import {
  buildAuthenticationOptions,
  buildRegistrationOptions,
  verifyAssertion,
  verifyRegistration,
} from "@/lib/passkey/webauthn";
import { evaluateBackupPolicy, restrictTransportsForPolicy } from "@/lib/passkey/backup-policy";
import { applyVerifiedAssertion } from "@/lib/passkey/credential-store";
import { statusPatch } from "@/lib/passkey/credential-status";
import { recordAudit } from "@/lib/passkey/audit";
import { describeDevice } from "@/lib/passkey/device-label";
import { isObjectIdString, parseWith, passkeyAssertionPayloadSchema } from "@/lib/passkey/validation";
import { consumeRateLimit } from "@/lib/rate-limit";
import {
  toAuditView,
  toAuthorizationView,
  toCredentialView,
  toStudentView,
  type NameMap,
} from "@/lib/passkey/views";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";

export interface ActionContext {
  ip?: string;
  userAgent?: string;
}

const isDuplicateKey = (error: unknown) =>
  Boolean(error && typeof error === "object" && (error as { code?: number }).code === 11000);

function assertNotSelf(actorId: string, studentId: string | Types.ObjectId) {
  if (actorId === studentId.toString()) {
    throw new PasskeyServiceError("SELF_ACTION_FORBIDDEN", 403, "You cannot perform this action on your own account.");
  }
}

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function getStudent(studentId: string) {
  if (!isObjectIdString(studentId)) {
    throw new PasskeyServiceError("STUDENT_NOT_FOUND", 404, "Student not found.");
  }
  const student = await User.findOne({ _id: studentId, role: "student" })
    .select("fullName email registerNumber roomNumber hostelBlock")
    .lean();
  if (!student) throw new PasskeyServiceError("STUDENT_NOT_FOUND", 404, "Student not found.");
  return student;
}

async function namesFor(ids: Array<Types.ObjectId | string | undefined | null>): Promise<NameMap> {
  const unique = Array.from(new Set(ids.filter(Boolean).map((id) => String(id))));
  if (unique.length === 0) return new Map();
  const users = await User.find({ _id: { $in: unique } }).select("fullName").lean();
  return new Map(users.map((u) => [u._id.toString(), u.fullName]));
}

/** An authorization is "open" while it is active, unconsumed and unexpired. */
function openAuthorizationFilter(at: Date, student?: string | Types.ObjectId): FilterQuery<unknown> {
  return {
    ...(student ? { student } : {}),
    active: true,
    expiresAt: { $gt: at },
    consumedAt: { $exists: false },
  };
}

/** Runs a strict audit write; if it fails the caller's `undo` runs and the action is refused. */
async function auditOrUndo(entry: Parameters<typeof recordAudit>[0], undo: () => Promise<unknown>) {
  try {
    await recordAudit(entry, { strict: true });
  } catch (error) {
    console.error("Passkey audit write failed; undoing the action:", error);
    try {
      await undo();
    } catch (undoError) {
      console.error("Failed to undo a passkey action after an audit failure:", undoError);
    }
    throw new PasskeyServiceError("AUDIT_FAILED", 500, "Could not record this action. Nothing was changed. Please try again.");
  }
}

/* ───────────────────────── Warden: authorize registration ───────────────────────── */

async function createAuthorization(input: {
  studentId: string;
  actorId: string;
  purpose: "initial" | "recovery" | "replacement";
  note?: string;
  reason?: string;
  event: Extract<PasskeyAuditEvent, "authorization_created" | "replacement_authorized">;
  ctx?: ActionContext;
  at: Date;
}) {
  // Clear this student's expired-but-still-"active" authorization so it cannot block a new one.
  await PasskeyRegistrationAuthorization.updateMany(
    { student: input.studentId, active: true, expiresAt: { $lte: input.at } },
    { $unset: { active: "" } }
  );

  let authorization;
  try {
    authorization = await PasskeyRegistrationAuthorization.create({
      student: input.studentId,
      authorizedBy: input.actorId,
      purpose: input.purpose,
      idVerified: true,
      note: input.note,
      expiresAt: new Date(input.at.getTime() + REGISTRATION_AUTHORIZATION_TTL_MS),
      active: true,
    });
  } catch (error) {
    if (isDuplicateKey(error)) {
      throw new PasskeyServiceError(
        "AUTHORIZATION_ALREADY_OPEN",
        409,
        "This student already has an open registration authorization. Cancel it first or wait for it to expire."
      );
    }
    throw error;
  }

  await auditOrUndo(
    {
      event: input.event,
      student: input.studentId,
      actor: input.actorId,
      actorRole: "warden",
      reason: input.reason ?? input.purpose,
      meta: { purpose: input.purpose, idVerified: true, validForMinutes: REGISTRATION_AUTHORIZATION_TTL_MS / 60_000 },
      ip: input.ctx?.ip,
      userAgent: input.ctx?.userAgent,
    },
    () => PasskeyRegistrationAuthorization.deleteOne({ _id: authorization._id })
  );

  return authorization;
}

export async function authorizeRegistration(input: {
  studentId: string;
  actorId: string;
  purpose: "initial" | "recovery";
  idVerified: boolean;
  note?: string;
  ctx?: ActionContext;
  now?: Date;
}) {
  assertNotSelf(input.actorId, input.studentId);
  if (input.idVerified !== true) {
    throw new PasskeyServiceError("ID_NOT_VERIFIED", 400, "Verify the student's college ID before authorizing.");
  }
  const student = await getStudent(input.studentId);

  if (await PasskeyCredential.exists({ student: student._id, active: true })) {
    throw new PasskeyServiceError(
      "HAS_ACTIVE_CREDENTIAL",
      409,
      "This student already has an active or pending passkey. Use device replacement to change it."
    );
  }

  const authorization = await createAuthorization({
    studentId: input.studentId,
    actorId: input.actorId,
    purpose: input.purpose,
    note: input.note,
    event: "authorization_created",
    ctx: input.ctx,
    at: input.now ?? new Date(),
  });
  return toAuthorizationView(authorization.toObject(), await namesFor([input.actorId]));
}

export async function cancelAuthorization(input: { studentId: string; actorId: string; ctx?: ActionContext; now?: Date }) {
  assertNotSelf(input.actorId, input.studentId);
  await getStudent(input.studentId);
  const at = input.now ?? new Date();

  const cancelled = await PasskeyRegistrationAuthorization.findOneAndUpdate(
    { student: input.studentId, active: true, consumedAt: { $exists: false } },
    { $set: { cancelledAt: at, cancelledBy: input.actorId }, $unset: { active: "" } },
    { new: false }
  ).lean();
  if (!cancelled) {
    throw new PasskeyServiceError("AUTHORIZATION_NOT_FOUND", 404, "This student has no open registration authorization.");
  }

  // Any registration challenge issued under it is dead too.
  await PasskeyChallenge.updateMany(
    { student: input.studentId, purpose: "registration", authorization: cancelled._id, consumedAt: { $exists: false } },
    { $set: { consumedAt: at } }
  );
  await recordAudit({
    event: "authorization_cancelled",
    student: input.studentId,
    actor: input.actorId,
    actorRole: "warden",
    ip: input.ctx?.ip,
    userAgent: input.ctx?.userAgent,
  });
}

/* ───────────────────────── Student: register a passkey ───────────────────────── */

async function loadOpenAuthorization(studentId: string, at: Date) {
  return PasskeyRegistrationAuthorization.findOne(openAuthorizationFilter(at, studentId)).lean();
}

const NOT_AUTHORIZED = () =>
  new PasskeyServiceError(
    "NOT_AUTHORIZED",
    403,
    "Passkey registration is not authorized for your account. Please visit the Warden with your college ID."
  );

export async function startRegistration(input: { studentId: string; ctx?: ActionContext; now?: Date }) {
  const at = input.now ?? new Date();
  const config = getWebAuthnConfig(); // throws PasskeyConfigError → 503 (fail closed)
  const student = await getStudent(input.studentId);

  const authorization = await loadOpenAuthorization(input.studentId, at);
  if (!authorization) throw NOT_AUTHORIZED();
  if (await PasskeyCredential.exists({ student: student._id, active: true })) {
    throw new PasskeyServiceError("HAS_ACTIVE_CREDENTIAL", 409, "You already have a passkey. Ask the Warden for a replacement.");
  }

  const options = await buildRegistrationOptions({
    config,
    studentId: input.studentId,
    userName: student.email,
    userDisplayName: student.fullName,
  });

  // Only the newest registration challenge for this authorization stays usable.
  await PasskeyChallenge.updateMany(
    { student: input.studentId, purpose: "registration", authorization: authorization._id, consumedAt: { $exists: false } },
    { $set: { consumedAt: at } }
  );
  const challenge = await createChallenge({
    challenge: options.challenge,
    student: input.studentId,
    purpose: "registration",
    authorization: authorization._id,
    now: at,
  });

  await recordAudit({
    event: "registration_started",
    student: input.studentId,
    actor: input.studentId,
    actorRole: "student",
    ip: input.ctx?.ip,
    userAgent: input.ctx?.userAgent,
  });

  return { challengeId: challenge.id as string, options, expiresAt: challenge.expiresAt.toISOString() };
}

export async function finishRegistration(input: {
  studentId: string;
  challengeId: string;
  response: RegistrationResponseJSON;
  ctx?: ActionContext;
  now?: Date;
}) {
  const at = input.now ?? new Date();
  const config = getWebAuthnConfig();
  const base = {
    student: input.studentId,
    actor: input.studentId,
    actorRole: "student" as const,
    ip: input.ctx?.ip,
    userAgent: input.ctx?.userAgent,
  };
  const failed = async (reason: string, detail?: string) => {
    await recordAudit({ event: "registration_failed", ...base, reason, meta: detail ? { detail } : undefined });
    return new PasskeyServiceError(
      "REGISTRATION_FAILED",
      400,
      "Passkey registration failed. Please try again or ask the Warden for help."
    );
  };

  await getStudent(input.studentId);

  // 1. The Warden's authorization must still be open (not expired, consumed or cancelled).
  const authorization = await loadOpenAuthorization(input.studentId, at);
  if (!authorization) {
    await recordAudit({ event: "registration_failed", ...base, reason: "no_open_authorization" });
    throw NOT_AUTHORIZED();
  }

  // 2. The challenge: bound to this student + this authorization, unexpired, single use.
  const consumed = await consumeChallenge({
    challengeId: input.challengeId,
    student: input.studentId,
    purpose: "registration",
    authorization: authorization._id.toString(),
    now: at,
  });
  if (!consumed.ok) throw await failed(`challenge_${consumed.reason}`);

  // 3. Cryptographic verification against the server-held challenge, RP ID and origin.
  const verified = await verifyRegistration({ config, response: input.response, expectedChallenge: consumed.challenge });
  if (!verified.ok) throw await failed(verified.reason, verified.detail);
  const { credential } = verified;

  // 4. Backup-eligibility / single-device policy (default "flag": record + surface, never block).
  const policy = evaluateBackupPolicy(getBackupPolicy().policy, {
    deviceType: credential.deviceType,
    backupEligible: credential.backupEligible,
    backedUp: credential.backedUp,
  });
  if (!policy.allowed) {
    await recordAudit({
      event: "registration_failed",
      ...base,
      reason: policy.reason,
      meta: {
        deviceType: credential.deviceType,
        backupEligible: credential.backupEligible,
        backedUp: credential.backedUp,
      },
    });
    throw new PasskeyServiceError(
      "REGISTRATION_POLICY",
      400,
      "This phone's passkey is synced or backed up across devices, which is not permitted under single-device policy. Please ask your Warden for help."
    );
  }

  // 5. Claim the authorization atomically: exactly one registration can ever use it.
  const claimed = await PasskeyRegistrationAuthorization.findOneAndUpdate(
    { _id: authorization._id, ...openAuthorizationFilter(at, input.studentId) },
    { $set: { consumedAt: at }, $unset: { active: "" } },
    { new: false }
  ).lean();
  if (!claimed) {
    await recordAudit({ event: "registration_failed", ...base, reason: "authorization_already_used" });
    throw NOT_AUTHORIZED();
  }

  // 6. Store it - pending until the Warden approves. The unique index on active credentials and on
  //    the credential ID are the final guards.
  let created;
  try {
    created = await PasskeyCredential.create({
      student: input.studentId,
      credentialId: credential.credentialId,
      publicKey: credential.publicKey,
      counter: credential.counter,
      transports: credential.transports,
      deviceType: credential.deviceType,
      backupEligible: credential.backupEligible,
      backedUp: credential.backedUp,
      aaguid: credential.aaguid,
      attestationFormat: credential.attestationFormat,
      status: "pending_approval",
      label: describeDevice(input.ctx?.userAgent),
      userAgent: input.ctx?.userAgent?.slice(0, 400),
      authorization: authorization._id,
      registeredAt: at,
      flags: policy.flags,
    });
  } catch (error) {
    if (isDuplicateKey(error)) throw await failed("duplicate_credential_or_active");
    throw error;
  }
  await PasskeyRegistrationAuthorization.updateOne({ _id: authorization._id }, { $set: { consumedCredential: created._id } });

  await recordAudit({
    event: "registration_completed",
    ...base,
    credential: created._id,
    meta: { backupEligible: credential.backupEligible, backedUp: credential.backedUp },
  });
  if (policy.flags.length > 0) {
    await recordAudit({
      event: "backup_flagged",
      ...base,
      credential: created._id,
      reason: policy.flags.join(","),
    });
  }

  return toCredentialView(created.toObject());
}

/* ───────────────────────── Warden: credential decisions ───────────────────────── */

async function loadCredential(credentialId: string) {
  if (!isObjectIdString(credentialId)) {
    throw new PasskeyServiceError("CREDENTIAL_NOT_FOUND", 404, "Credential not found.");
  }
  const credential = await PasskeyCredential.findById(credentialId)
    .select("student status deviceType backupEligible backedUp")
    .lean();
  if (!credential) throw new PasskeyServiceError("CREDENTIAL_NOT_FOUND", 404, "Credential not found.");
  return credential;
}

export async function approveCredential(input: { credentialId: string; actorId: string; ctx?: ActionContext; now?: Date }) {
  const credential = await loadCredential(input.credentialId);
  assertNotSelf(input.actorId, credential.student);

  const policyCheck = evaluateBackupPolicy(getBackupPolicy().policy, {
    deviceType: credential.deviceType,
    backupEligible: Boolean(credential.backupEligible),
    backedUp: Boolean(credential.backedUp),
  });
  if (!policyCheck.allowed) {
    throw new PasskeyServiceError(
      "REGISTRATION_POLICY",
      409,
      "This pending passkey is synced or backed up across devices and cannot be approved under strict single-device policy. Reject it and ask the student to register a single-device passkey."
    );
  }

  const at = input.now ?? new Date();

  const patch = statusPatch("approved");
  const result = await PasskeyCredential.updateOne(
    { _id: input.credentialId, status: "pending_approval" },
    { $set: { ...patch.$set, approvedBy: input.actorId, approvedAt: at } }
  );
  if (result.matchedCount !== 1) {
    throw new PasskeyServiceError("INVALID_STATE", 409, "Only a pending credential can be approved.");
  }

  await auditOrUndo(
    {
      event: "credential_approved",
      student: credential.student,
      actor: input.actorId,
      actorRole: "warden",
      credential: input.credentialId,
      ip: input.ctx?.ip,
      userAgent: input.ctx?.userAgent,
    },
    () =>
      PasskeyCredential.updateOne(
        { _id: input.credentialId, status: "approved", approvedBy: input.actorId, approvedAt: at },
        { $set: statusPatch("pending_approval").$set, $unset: { approvedBy: "", approvedAt: "" } }
      )
  );
}

export async function rejectCredential(input: { credentialId: string; actorId: string; reason: string; ctx?: ActionContext; now?: Date }) {
  const credential = await loadCredential(input.credentialId);
  assertNotSelf(input.actorId, credential.student);
  const at = input.now ?? new Date();

  const patch = statusPatch("rejected");
  const result = await PasskeyCredential.updateOne(
    { _id: input.credentialId, status: "pending_approval" },
    { $set: { ...patch.$set, rejectedBy: input.actorId, rejectedAt: at, rejectedReason: input.reason }, $unset: patch.$unset }
  );
  if (result.matchedCount !== 1) {
    throw new PasskeyServiceError("INVALID_STATE", 409, "Only a pending credential can be rejected. Use revoke for an approved one.");
  }
  await recordAudit({
    event: "credential_rejected",
    student: credential.student,
    actor: input.actorId,
    actorRole: "warden",
    credential: input.credentialId,
    reason: input.reason,
    ip: input.ctx?.ip,
    userAgent: input.ctx?.userAgent,
  });
}

async function revokeInternal(input: { credentialId: string; actorId: string; reason: string; ctx?: ActionContext; at: Date }) {
  const patch = statusPatch("revoked");
  // Compare-and-set on status: whichever of {revoke, approve, assertion} reaches the database
  // first wins, and nothing can resurrect a revoked credential afterwards.
  const revoked = await PasskeyCredential.findOneAndUpdate(
    { _id: input.credentialId, status: { $in: ["pending_approval", "approved"] } },
    { $set: { ...patch.$set, revokedBy: input.actorId, revokedAt: input.at, revokedReason: input.reason }, $unset: patch.$unset },
    { new: false }
  )
    .select("student status")
    .lean();
  if (!revoked) {
    throw new PasskeyServiceError("INVALID_STATE", 409, "This credential is not active, so it cannot be revoked.");
  }

  // Attendance challenges already issued for this student are dead as well.
  await PasskeyChallenge.updateMany(
    { student: revoked.student, purpose: "authentication", consumedAt: { $exists: false } },
    { $set: { consumedAt: input.at } }
  );
  await recordAudit({
    event: "credential_revoked",
    student: revoked.student,
    actor: input.actorId,
    actorRole: "warden",
    credential: input.credentialId,
    reason: input.reason,
    meta: { previousStatus: revoked.status },
    ip: input.ctx?.ip,
    userAgent: input.ctx?.userAgent,
  });
  return revoked;
}

export async function revokeCredential(input: { credentialId: string; actorId: string; reason: string; ctx?: ActionContext; now?: Date }) {
  const credential = await loadCredential(input.credentialId);
  assertNotSelf(input.actorId, credential.student);
  await revokeInternal({ ...input, at: input.now ?? new Date() });
}

/** Device replacement: revokes the student's current credential and opens a fresh authorization. */
export async function authorizeReplacement(input: {
  studentId: string;
  actorId: string;
  reason: string;
  idVerified: boolean;
  note?: string;
  ctx?: ActionContext;
  now?: Date;
}) {
  assertNotSelf(input.actorId, input.studentId);
  if (input.idVerified !== true) {
    throw new PasskeyServiceError("ID_NOT_VERIFIED", 400, "Verify the student's college ID before authorizing.");
  }
  await getStudent(input.studentId);
  const at = input.now ?? new Date();

  const active = await PasskeyCredential.findOne({ student: input.studentId, active: true }).select("_id").lean();
  if (!active) {
    throw new PasskeyServiceError("NO_ACTIVE_CREDENTIAL", 409, "This student has no active passkey to replace. Use a normal authorization instead.");
  }
  // Check BEFORE revoking so a refused request changes nothing.
  if (await PasskeyRegistrationAuthorization.exists(openAuthorizationFilter(at, input.studentId))) {
    throw new PasskeyServiceError(
      "AUTHORIZATION_ALREADY_OPEN",
      409,
      "This student already has an open registration authorization. Cancel it first."
    );
  }

  await revokeInternal({
    credentialId: active._id.toString(),
    actorId: input.actorId,
    reason: `Replacement authorized: ${input.reason}`,
    ctx: input.ctx,
    at,
  });

  const authorization = await createAuthorization({
    studentId: input.studentId,
    actorId: input.actorId,
    purpose: "replacement",
    note: input.note,
    reason: input.reason,
    event: "replacement_authorized",
    ctx: input.ctx,
    at,
  });
  return toAuthorizationView(authorization.toObject(), await namesFor([input.actorId]));
}

/* ───────────────────────── Read models ───────────────────────── */

export async function getMyPasskeyStatus(studentId: string, now: Date = new Date()) {
  const [active, authorization, last] = await Promise.all([
    PasskeyCredential.findOne({ student: studentId, active: true }).lean(),
    loadOpenAuthorization(studentId, now),
    PasskeyCredential.findOne({ student: studentId, active: { $exists: false } })
      .sort({ registeredAt: -1, _id: -1 })
      .select("status label registeredAt revokedAt revokedReason rejectedAt rejectedReason")
      .lean(),
  ]);
  return {
    enrollment: active ? (active.status as "pending_approval" | "approved") : ("none" as const),
    device: active
      ? {
          label: active.label ?? "Unknown device",
          registeredAt: active.registeredAt.toISOString(),
          approvedAt: active.approvedAt?.toISOString(),
          lastUsedAt: active.lastUsedAt?.toISOString(),
        }
      : undefined,
    registrationAuthorized: Boolean(authorization),
    ...(authorization ? { authorizationPurpose: authorization.purpose } : {}),
    authorizationExpiresAt: authorization?.expiresAt.toISOString(),
    lastOutcome: !active && last ? (last.status as "rejected" | "revoked") : undefined,
    ...(last
      ? {
          previousCredential: {
            status: last.status as "rejected" | "revoked",
            label: last.label ?? "Unknown device",
            registeredAt: last.registeredAt.toISOString(),
            revokedAt: last.revokedAt?.toISOString(),
            revokedReason: last.revokedReason,
            rejectedAt: last.rejectedAt?.toISOString(),
            rejectedReason: last.rejectedReason,
          },
        }
      : {}),
  };
}

export async function listPasskeyOverview(input: {
  q?: string;
  filter: "all" | "approved" | "pending" | "not_enrolled" | "authorized" | "revoked" | "rejected";
  page: number;
  limit: number;
  now?: Date;
}) {
  const at = input.now ?? new Date();
  const where: FilterQuery<unknown> = { role: "student" };
  if (input.q) {
    const pattern = new RegExp(escapeRegex(input.q), "i");
    where.$or = [{ fullName: pattern }, { email: pattern }, { registerNumber: pattern }];
  }

  if (input.filter === "approved" || input.filter === "pending") {
    where._id = {
      $in: await PasskeyCredential.distinct("student", {
        active: true,
        status: input.filter === "approved" ? "approved" : "pending_approval",
      }),
    };
  } else if (input.filter === "not_enrolled") {
    where._id = { $nin: await PasskeyCredential.distinct("student", { active: true }) };
  } else if (input.filter === "authorized") {
    where._id = { $in: await PasskeyRegistrationAuthorization.distinct("student", openAuthorizationFilter(at)) };
  } else if (input.filter === "revoked" || input.filter === "rejected") {
    const targetStatus = input.filter === "revoked" ? "revoked" : "rejected";
    const matched = await PasskeyCredential.aggregate<{ _id: Types.ObjectId }>([
      { $sort: { registeredAt: -1, _id: -1 } },
      { $group: { _id: "$student", latestStatus: { $first: "$status" } } },
      { $match: { latestStatus: targetStatus } },
    ]);
    where._id = { $in: matched.map((m) => m._id) };
  }

  const [total, students, totalStudents, approvedCount, pendingCount, revokedCount] = await Promise.all([
    User.countDocuments(where),
    User.find(where)
      .sort({ fullName: 1, _id: 1 })
      .skip((input.page - 1) * input.limit)
      .limit(input.limit)
      .select("fullName email registerNumber roomNumber hostelBlock")
      .lean(),
    User.countDocuments({ role: "student" }),
    PasskeyCredential.countDocuments({ active: true, status: "approved" }),
    PasskeyCredential.countDocuments({ active: true, status: "pending_approval" }),
    PasskeyCredential.countDocuments({ status: "revoked" }),
  ]);

  const ids = students.map((s) => s._id);
  const [credentials, authorizations] = await Promise.all([
    PasskeyCredential.find({ student: { $in: ids }, active: true }).lean(),
    PasskeyRegistrationAuthorization.find(openAuthorizationFilter(at)).where("student").in(ids).lean(),
  ]);
  const credentialByStudent = new Map(credentials.map((c) => [c.student.toString(), c]));
  const authorizationByStudent = new Map(authorizations.map((a) => [a.student.toString(), a]));

  const noActiveIds = ids.filter((id) => !credentialByStudent.has(id.toString()));
  const inactiveCredentials = noActiveIds.length
    ? await PasskeyCredential.find({ student: { $in: noActiveIds }, active: { $exists: false } })
        .sort({ registeredAt: -1, _id: -1 })
        .lean()
    : [];
  const lastCredentialByStudent = new Map<string, (typeof inactiveCredentials)[number]>();
  for (const cred of inactiveCredentials) {
    const key = cred.student.toString();
    if (!lastCredentialByStudent.has(key)) {
      lastCredentialByStudent.set(key, cred);
    }
  }

  return {
    page: input.page,
    limit: input.limit,
    total,
    summary: {
      totalStudents,
      approved: approvedCount,
      pending: pendingCount,
      notEnrolled: Math.max(0, totalStudents - approvedCount - pendingCount),
      revoked: revokedCount,
    },
    students: students.map((student) => {
      const sid = student._id.toString();
      const credential = credentialByStudent.get(sid);
      const lastCredential = !credential ? lastCredentialByStudent.get(sid) : undefined;
      const authorization = authorizationByStudent.get(sid);
      return {
        ...toStudentView(student),
        passkey: credential
          ? toCredentialView(credential)
          : { status: "none" as const },
        ...(lastCredential ? { lastCredential: toCredentialView(lastCredential) } : {}),
        registrationOpen: Boolean(authorization),
        ...(authorization ? { authorizationPurpose: authorization.purpose } : {}),
        authorizationExpiresAt: authorization?.expiresAt.toISOString(),
      };
    }),
  };
}

export async function getStudentPasskeyDetail(studentId: string, now: Date = new Date()) {
  const student = await getStudent(studentId);
  const [credentials, authorization, audit] = await Promise.all([
    PasskeyCredential.find({ student: studentId }).sort({ registeredAt: -1 }).limit(50).lean(),
    loadOpenAuthorization(studentId, now),
    PasskeyAuditLog.find({ student: studentId }).sort({ createdAt: -1 }).limit(30).lean(),
  ]);
  const names = await namesFor([
    studentId,
    authorization?.authorizedBy,
    ...credentials.flatMap((c) => [c.approvedBy, c.rejectedBy, c.revokedBy]),
    ...audit.flatMap((a) => [a.actor, a.student]),
  ]);
  return {
    student: toStudentView(student),
    credentials: credentials.map((c) => toCredentialView(c, names)),
    openAuthorization: authorization ? toAuthorizationView(authorization, names) : null,
    recentHistory: audit.map((entry) => toAuditView(entry, names)),
  };
}

const HISTORY_CATEGORIES: Record<"registration" | "revocation" | "attendance", PasskeyAuditEvent[]> = {
  registration: [
    "authorization_created",
    "authorization_cancelled",
    "replacement_authorized",
    "registration_started",
    "registration_completed",
    "registration_failed",
    "credential_approved",
    "credential_rejected",
    "backup_flagged",
  ],
  revocation: ["credential_revoked", "replacement_authorized"],
  attendance: ["attendance_challenge_issued", "attendance_verified", "attendance_rejected", "counter_regression"],
};

export async function listPasskeyHistory(input: {
  studentId?: string;
  category: "all" | "registration" | "revocation" | "attendance";
  page: number;
  limit: number;
}) {
  const where: FilterQuery<unknown> = {};
  if (input.studentId) where.student = input.studentId;
  if (input.category !== "all") where.event = { $in: HISTORY_CATEGORIES[input.category] };
  else where.event = { $nin: ["rate_limited"] };

  const [total, entries] = await Promise.all([
    PasskeyAuditLog.countDocuments(where),
    PasskeyAuditLog.find(where)
      .sort({ createdAt: -1, _id: -1 })
      .skip((input.page - 1) * input.limit)
      .limit(input.limit)
      .lean(),
  ]);
  const names = await namesFor(entries.flatMap((e) => [e.actor, e.student]));
  return { page: input.page, limit: input.limit, total, entries: entries.map((e) => toAuditView(e, names)) };
}

/* ───────────────────────── Availability & attendance authentication ───────────────────────── */

export function getPasskeyAvailability(role?: UserRole) {
  const enforcement = getPasskeyEnforcement().mode;
  const backupPolicy = getBackupPolicy().policy;
  try {
    getWebAuthnConfig();
    return {
      available: true as const,
      enforcement,
      backupPolicy,
    };
  } catch (error) {
    if (error instanceof PasskeyConfigError) {
      return {
        available: false as const,
        code: "PASSKEY_NOT_CONFIGURED" as const,
        enforcement,
        backupPolicy,
        message: configErrorMessageForRole(role),
      };
    }
    throw error;
  }
}

export async function startAttendanceAuthentication(input: {
  studentId: string;
  attendanceSessionId: string;
  ctx?: ActionContext;
  now?: Date;
}) {
  const at = input.now ?? new Date();
  const config = getWebAuthnConfig();
  await getStudent(input.studentId);

  const active = await PasskeyCredential.findOne({ student: input.studentId, active: true })
    .select("credentialId transports status deviceType backupEligible backedUp")
    .lean();

  if (!active) {
    const lastRevoked = await PasskeyCredential.findOne({ student: input.studentId, status: "revoked" })
      .select("_id")
      .lean();
    throw new PasskeyServiceError(
      "PASSKEY_NOT_ENROLLED",
      403,
      lastRevoked
        ? "Your passkey was revoked. Open the Passkey page and ask your Warden to authorize a replacement."
        : "You do not have an approved passkey yet. Visit the Passkey page and ask your Warden to authorize registration."
    );
  }
  if (active.status !== "approved") {
    throw new PasskeyServiceError(
      "PASSKEY_PENDING_APPROVAL",
      403,
      "Your registered passkey is pending Warden approval. Ask your Warden to approve it before marking attendance."
    );
  }

  const backupMode = getBackupPolicy().policy;
  const storedPolicy = evaluateBackupPolicy(backupMode, {
    deviceType: active.deviceType,
    backupEligible: Boolean(active.backupEligible),
    backedUp: Boolean(active.backedUp),
  });
  if (!storedPolicy.allowed) {
    await recordAudit({
      event: "attendance_rejected",
      student: input.studentId,
      actor: input.studentId,
      actorRole: "student",
      credential: active._id,
      attendanceSession: input.attendanceSessionId,
      reason: "stored_credential_policy_violation",
      meta: {
        deviceType: active.deviceType,
        backupEligible: Boolean(active.backupEligible),
        backedUp: Boolean(active.backedUp),
      },
      ip: input.ctx?.ip,
      userAgent: input.ctx?.userAgent,
    });
    throw new PasskeyServiceError(
      "PASSKEY_VERIFICATION_FAILED",
      403,
      "Your registered passkey is synced or backed up, which is not permitted under single-device policy. Please ask your Warden to authorize a replacement passkey on your primary device."
    );
  }

  const options = await buildAuthenticationOptions({
    config,
    allowCredentials: [
      {
        credentialId: active.credentialId,
        transports: restrictTransportsForPolicy(active.transports, backupMode),
      },
    ],
  });

  // Supersede older unconsumed authentication challenges for this student + session.
  await PasskeyChallenge.updateMany(
    {
      student: input.studentId,
      purpose: "authentication",
      attendanceSession: input.attendanceSessionId,
      consumedAt: { $exists: false },
    },
    { $set: { consumedAt: at } }
  );

  const challenge = await createChallenge({
    challenge: options.challenge,
    student: input.studentId,
    purpose: "authentication",
    attendanceSession: input.attendanceSessionId,
    now: at,
  });

  await recordAudit({
    event: "attendance_challenge_issued",
    student: input.studentId,
    actor: input.studentId,
    actorRole: "student",
    credential: active._id,
    attendanceSession: input.attendanceSessionId,
    ip: input.ctx?.ip,
    userAgent: input.ctx?.userAgent,
  });

  return {
    challengeId: challenge.id as string,
    options,
    expiresAt: challenge.expiresAt.toISOString(),
  };
}

export async function verifyAttendanceAssertion(input: {
  studentId: string;
  attendanceSessionId: string;
  passkey?: unknown;
  ctx?: ActionContext;
  now?: Date;
}): Promise<{ required: false; verified: false } | { required: true; verified: true; credentialRecordId: string }> {
  const at = input.now ?? new Date();
  const enforcement = getPasskeyEnforcement().mode;
  if (enforcement === "off") {
    return { required: false, verified: false };
  }

  const active = await PasskeyCredential.findOne({ student: input.studentId, active: true })
    .select("+publicKey")
    .lean();

  const approved = active && active.status === "approved" ? active : null;
  const required = enforcement === "all" || (enforcement === "enrolled" && Boolean(approved));
  if (!required) {
    return { required: false, verified: false };
  }

  // Fail closed when enforcement is active for this student and WebAuthn is unconfigured.
  const config = getWebAuthnConfig();

  const baseAudit = {
    student: input.studentId,
    actor: input.studentId,
    actorRole: "student" as const,
    attendanceSession: input.attendanceSessionId,
    ip: input.ctx?.ip,
    userAgent: input.ctx?.userAgent,
  };

  if (!approved) {
    if (active?.status === "pending_approval") {
      await recordAudit({
        event: "attendance_rejected",
        ...baseAudit,
        credential: active._id,
        reason: "credential_pending_approval",
      });
      throw new PasskeyServiceError(
        "PASSKEY_PENDING_APPROVAL",
        403,
        "Your passkey is pending Warden approval. Ask your Warden to approve it before marking attendance."
      );
    }
    const lastRevoked = await PasskeyCredential.findOne({ student: input.studentId, status: "revoked" })
      .select("_id")
      .lean();
    await recordAudit({
      event: "attendance_rejected",
      ...baseAudit,
      reason: lastRevoked ? "credential_revoked" : "no_approved_passkey",
    });
    throw new PasskeyServiceError(
      "PASSKEY_NOT_ENROLLED",
      403,
      lastRevoked
        ? "Your passkey was revoked. Open the Passkey page and ask your Warden to authorize a replacement."
        : "An approved passkey is required to mark attendance. Visit the Passkey page and ask your Warden to authorize registration."
    );
  }

  const verifyLimit = await consumeRateLimit({
    key: `passkey:att-verify:u:${input.studentId}`,
    limit: PASSKEY_RATE_LIMITS.attendanceVerify.limit,
    windowMs: PASSKEY_RATE_LIMITS.attendanceVerify.windowMs,
    now: at,
  });
  if (!verifyLimit.allowed) {
    await recordAudit({
      event: "rate_limited",
      ...baseAudit,
      credential: approved._id,
      reason: "attendance_verify",
    });
    throw new PasskeyServiceError("RATE_LIMITED", 429, "Too many passkey verification attempts. Please wait a moment and try again.");
  }

  const backupMode = getBackupPolicy().policy;
  const storedPolicy = evaluateBackupPolicy(backupMode, {
    deviceType: approved.deviceType,
    backupEligible: Boolean(approved.backupEligible),
    backedUp: Boolean(approved.backedUp),
  });
  if (!storedPolicy.allowed) {
    await recordAudit({
      event: "attendance_rejected",
      ...baseAudit,
      credential: approved._id,
      reason: "stored_credential_policy_violation",
      meta: {
        deviceType: approved.deviceType,
        backupEligible: Boolean(approved.backupEligible),
        backedUp: Boolean(approved.backedUp),
      },
    });
    throw new PasskeyServiceError(
      "PASSKEY_VERIFICATION_FAILED",
      403,
      "Your registered passkey is synced or backed up, which is not permitted under single-device policy. Please ask your Warden to authorize a replacement passkey on your primary device."
    );
  }

  if (!input.passkey || typeof input.passkey !== "object") {
    throw new PasskeyServiceError(
      "PASSKEY_REQUIRED",
      403,
      "Passkey verification is required to mark attendance."
    );
  }

  const parsed = parseWith(passkeyAssertionPayloadSchema, input.passkey);

  const consumed = await consumeChallenge({
    challengeId: parsed.challengeId,
    student: input.studentId,
    purpose: "authentication",
    attendanceSession: input.attendanceSessionId,
    now: at,
  });
  if (!consumed.ok) {
    await recordAudit({
      event: "attendance_rejected",
      ...baseAudit,
      credential: approved._id,
      reason: `challenge_${consumed.reason}`,
    });
    throw new PasskeyServiceError(
      "PASSKEY_VERIFICATION_FAILED",
      403,
      "Passkey challenge expired or already used. Please verify your passkey again."
    );
  }

  const verified = await verifyAssertion({
    config,
    response: parsed.response as unknown as AuthenticationResponseJSON,
    expectedChallenge: consumed.challenge,
    credential: {
      credentialId: approved.credentialId,
      publicKey: approved.publicKey,
      counter: approved.counter,
      transports: approved.transports,
    },
  });

  if (!verified.ok) {
    if (verified.detail && /counter/i.test(verified.detail)) {
      await recordAudit({
        event: "counter_regression",
        ...baseAudit,
        credential: approved._id,
        reason: verified.detail,
      });
    }
    await recordAudit({
      event: "attendance_rejected",
      ...baseAudit,
      credential: approved._id,
      reason: verified.reason,
      meta: verified.detail ? { detail: verified.detail } : undefined,
    });
    throw new PasskeyServiceError(
      "PASSKEY_VERIFICATION_FAILED",
      403,
      "Passkey verification failed. Please try again using your registered device."
    );
  }

  const backupPolicy = evaluateBackupPolicy(backupMode, {
    deviceType: verified.assertion.deviceType,
    backupEligible: verified.assertion.backupEligible,
    backedUp: verified.assertion.backedUp,
  });
  if (!backupPolicy.allowed) {
    await recordAudit({
      event: "attendance_rejected",
      ...baseAudit,
      credential: approved._id,
      reason: backupPolicy.reason,
      meta: {
        deviceType: verified.assertion.deviceType,
        backupEligible: verified.assertion.backupEligible,
        backedUp: verified.assertion.backedUp,
      },
    });
    throw new PasskeyServiceError(
      "PASSKEY_VERIFICATION_FAILED",
      403,
      "This passkey is synced or backed up across devices, which is not permitted under single-device policy. Please ask your Warden to authorize a replacement passkey on your primary device."
    );
  }

  const applied = await applyVerifiedAssertion({
    credentialDocId: approved._id.toString(),
    expectedCounter: approved.counter,
    newCounter: verified.assertion.newCounter,
    deviceType: verified.assertion.deviceType,
    backedUp: verified.assertion.backedUp,
    flags: backupPolicy.flags,
    requireStrictSingleDevice: backupMode === "enforce",
    now: at,
  });

  if (!applied) {
    await recordAudit({
      event: "attendance_rejected",
      ...baseAudit,
      credential: approved._id,
      reason: "credential_revoked_or_counter_race",
    });
    throw new PasskeyServiceError(
      "PASSKEY_VERIFICATION_FAILED",
      403,
      "Passkey verification could not be completed. Please try again or contact the Warden."
    );
  }

  await recordAudit({
    event: "attendance_verified",
    ...baseAudit,
    credential: approved._id,
    meta: {
      backupEligible: verified.assertion.backupEligible,
      backedUp: verified.assertion.backedUp,
    },
  });

  return {
    required: true,
    verified: true,
    credentialRecordId: approved._id.toString(),
  };
}
