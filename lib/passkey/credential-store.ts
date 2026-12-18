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
  deviceType?: "singleDevice" | "multiDevice";
  backedUp: boolean;
  flags: string[];
  requireStrictSingleDevice?: boolean;
  now?: Date;
}

/**
 * Records a successfully VERIFIED assertion against the credential, atomically:
 *   • only while the credential is still "approved" (a revocation racing with the assertion wins),
 *   • only if the stored counter is still what verification used (two assertions that both read the
 *     same counter cannot both advance it),
 *   • when strict single-device policy is active, only while the stored credential remains
 *     deviceType="singleDevice", backupEligible=false, backedUp=false.
 * Returns false when the guard did not match - the caller must then reject the attendance.
 */
export async function applyVerifiedAssertion(outcome: AssertionOutcome): Promise<boolean> {
  const now = outcome.now ?? new Date();
  if (outcome.requireStrictSingleDevice && (outcome.deviceType !== "singleDevice" || outcome.backedUp)) {
    return false;
  }
  const result = await PasskeyCredential.updateOne(
    {
      _id: outcome.credentialDocId,
      status: "approved",
      counter: outcome.expectedCounter,
      ...(outcome.requireStrictSingleDevice
        ? { deviceType: "singleDevice", backupEligible: false, backedUp: false }
        : {}),
    },
    {
      $set: {
        counter: outcome.newCounter,
        ...(outcome.deviceType ? { deviceType: outcome.deviceType } : {}),
        backedUp: outcome.backedUp,
        lastUsedAt: now,
      },
      ...(outcome.flags.length ? { $addToSet: { flags: { $each: outcome.flags } } } : {}),
    }
  );
  return result.matchedCount === 1;
}
