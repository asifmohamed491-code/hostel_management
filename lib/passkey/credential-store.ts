// lib/passkey/credential-store.ts
//
// Database operations on credentials that must be atomic. Stage 1 contains the one needed by the
// attendance path; the Warden state transitions (approve / reject / revoke) arrive in Stage 2 and
// will reuse statusPatch() from lib/passkey/credential-status.ts.
import { PasskeyCredential } from "@/models/PasskeyCredential";

export interface AssertionOutcome {
  /** Mongo _id of the credential document */
  credentialDocId: string;
  /** The counter value read before verification - the compare-and-set guard. */
  expectedCounter: number;
  newCounter: number;
  backedUp: boolean;
  flags: string[];
  now?: Date;
}

/**
 * Records a successfully VERIFIED assertion against the credential, atomically:
 *   • only while the credential is still "approved" (a revocation racing with the assertion wins),
 *   • only if the stored counter is still what verification used (two assertions that both read the
 *     same counter cannot both advance it).
 * Returns false when the guard did not match - the caller must then reject the attendance.
 */
export async function applyVerifiedAssertion(outcome: AssertionOutcome): Promise<boolean> {
  const now = outcome.now ?? new Date();
  const result = await PasskeyCredential.updateOne(
    { _id: outcome.credentialDocId, status: "approved", counter: outcome.expectedCounter },
    {
      $set: {
        counter: outcome.newCounter,
        backedUp: outcome.backedUp,
        lastUsedAt: now,
      },
      ...(outcome.flags.length ? { $addToSet: { flags: { $each: outcome.flags } } } : {}),
    }
  );
  return result.matchedCount === 1;
}
