// lib/passkey/challenges.ts
//
// Challenge lifecycle: create (bound, short-lived) and consume (atomic, single use).
//
// consumeChallenge() is a single findOneAndUpdate whose filter requires ALL of:
//   _id matches · same student · same purpose · same binding (attendance session / authorization)
//   · not yet consumed · not expired
// and whose update sets consumedAt. MongoDB applies that atomically, so for any number of
// concurrent submissions of the same challenge exactly one can win. A failed attempt still
// burns nothing it didn't own: the filter simply matches nothing.
//
// The challenge is consumed BEFORE the assertion/attestation is cryptographically verified, so a
// bad or replayed response can never be retried against the same challenge.
import mongoose, { type Types } from "mongoose";
import { PasskeyChallenge, type ChallengePurpose, type IPasskeyChallenge } from "@/models/PasskeyChallenge";
import { CHALLENGE_TTL_MS } from "@/lib/passkey/config";

export type { ChallengePurpose };

export interface CreateChallengeInput {
  /** base64url challenge produced by the WebAuthn library (options.challenge) */
  challenge: string;
  student: string | Types.ObjectId;
  purpose: ChallengePurpose;
  attendanceSession?: string | Types.ObjectId;
  authorization?: string | Types.ObjectId;
  now?: Date;
  ttlMs?: number;
}

function requireBinding(purpose: ChallengePurpose, attendanceSession: unknown, authorization: unknown) {
  if (purpose === "authentication" && !attendanceSession) {
    throw new TypeError("Authentication challenges must be bound to an attendance session.");
  }
  if (purpose === "registration" && !authorization) {
    throw new TypeError("Registration challenges must be bound to a Warden authorization.");
  }
}

export async function createChallenge(input: CreateChallengeInput): Promise<IPasskeyChallenge> {
  requireBinding(input.purpose, input.attendanceSession, input.authorization);
  const now = input.now ?? new Date();
  return PasskeyChallenge.create({
    challenge: input.challenge,
    student: input.student,
    purpose: input.purpose,
    attendanceSession: input.purpose === "authentication" ? input.attendanceSession : undefined,
    authorization: input.purpose === "registration" ? input.authorization : undefined,
    createdAt: now,
    expiresAt: new Date(now.getTime() + (input.ttlMs ?? CHALLENGE_TTL_MS)),
  });
}

export type ConsumeFailureReason =
  | "not_found"
  | "wrong_student"
  | "wrong_purpose"
  | "wrong_binding"
  | "expired"
  | "already_used";

export type ConsumeResult =
  | { ok: true; challenge: string; challengeDocId: string }
  | { ok: false; reason: ConsumeFailureReason };

export interface ConsumeChallengeInput {
  challengeId: string;
  student: string;
  purpose: ChallengePurpose;
  attendanceSession?: string;
  authorization?: string;
  now?: Date;
}

export async function consumeChallenge(input: ConsumeChallengeInput): Promise<ConsumeResult> {
  requireBinding(input.purpose, input.attendanceSession, input.authorization);
  const now = input.now ?? new Date();

  if (!mongoose.isValidObjectId(input.challengeId) || !mongoose.isValidObjectId(input.student)) {
    return { ok: false, reason: "not_found" };
  }

  const bindingFilter =
    input.purpose === "authentication"
      ? { attendanceSession: input.attendanceSession }
      : { authorization: input.authorization };

  const consumed = await PasskeyChallenge.findOneAndUpdate(
    {
      _id: input.challengeId,
      student: input.student,
      purpose: input.purpose,
      ...bindingFilter,
      consumedAt: { $exists: false },
      expiresAt: { $gt: now },
    },
    { $set: { consumedAt: now } },
    { new: false }
  ).lean();

  if (consumed) {
    return { ok: true, challenge: consumed.challenge, challengeDocId: consumed._id.toString() };
  }

  // Nothing matched: work out why, for the audit log only (callers must show one generic error).
  const existing = await PasskeyChallenge.findById(input.challengeId).lean();
  if (!existing) return { ok: false, reason: "not_found" };
  if (existing.student.toString() !== input.student) return { ok: false, reason: "wrong_student" };
  if (existing.purpose !== input.purpose) return { ok: false, reason: "wrong_purpose" };
  const storedBinding = (input.purpose === "authentication" ? existing.attendanceSession : existing.authorization)?.toString();
  const givenBinding = input.purpose === "authentication" ? input.attendanceSession : input.authorization;
  if (storedBinding !== givenBinding) return { ok: false, reason: "wrong_binding" };
  if (existing.consumedAt) return { ok: false, reason: "already_used" };
  if (existing.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "expired" };
  return { ok: false, reason: "already_used" }; // lost a race with a concurrent consumer
}
