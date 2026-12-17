// lib/passkey/credential-status.ts
//
// Lifecycle of a PasskeyCredential and the single place that defines which statuses count as
// "active". The partial unique index on PasskeyCredential(student) { active: true } is what
// guarantees ONE active credential per student, so `active` must always mirror `status`:
//
//   pending_approval  → active   (waiting for the Warden)
//   approved          → active   (the only status that can authenticate attendance)
//   rejected          → inactive (terminal)
//   revoked           → inactive (terminal)
//
// Anything that changes `status` with updateOne()/findOneAndUpdate() (mongoose hooks do not run
// for those) MUST use statusPatch() so `active` stays in sync.

export type CredentialStatus = "pending_approval" | "approved" | "rejected" | "revoked";

export const CREDENTIAL_STATUSES: readonly CredentialStatus[] = [
  "pending_approval",
  "approved",
  "rejected",
  "revoked",
];

const TRANSITIONS: Record<CredentialStatus, readonly CredentialStatus[]> = {
  pending_approval: ["approved", "rejected", "revoked"],
  approved: ["revoked"],
  rejected: [],
  revoked: [],
};

export function isActiveStatus(status: CredentialStatus): boolean {
  return status === "pending_approval" || status === "approved";
}

export function canTransition(from: CredentialStatus, to: CredentialStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export interface StatusPatch {
  $set: { status: CredentialStatus; active?: true };
  $unset?: { active: "" };
}

/** Update document that moves a credential to `next` and keeps the `active` marker consistent. */
export function statusPatch(next: CredentialStatus): StatusPatch {
  if (isActiveStatus(next)) {
    return { $set: { status: next, active: true } };
  }
  return { $set: { status: next }, $unset: { active: "" } };
}
