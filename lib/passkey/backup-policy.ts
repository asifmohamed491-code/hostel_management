// lib/passkey/backup-policy.ts
//
// Backup-eligibility (BE) / backup-state (BS) policy. WebAuthn authenticator data carries:
//   BE = 1  → the credential CAN be synced/backed up (a "multi-device" passkey)
//   BS = 1  → it currently IS backed up
// A BE=1 credential can leave the phone it was created on (e.g. via iCloud Keychain or Google
// Password Manager). BE=0 is the closest a web app can get to "device-bound".
//
// Modes (PASSKEY_BE_POLICY):
//   off     → no evaluation, no flags (values are still stored on the credential)
//   flag    → never blocks; BE/BS are surfaced as review flags (DEFAULT)
//   enforce → rejects any backup-eligible credential. NOT to be enabled until it has been tested
//             on real Android and iOS devices: iOS passkeys are generally always BE=1, and
//             Android Google Password Manager passkeys usually are too.
import type { BackupPolicy } from "@/lib/passkey/config";

export type BackupFlag = "BACKUP_ELIGIBLE" | "BACKED_UP";
export type CredentialDeviceType = "singleDevice" | "multiDevice";

export interface BackupPolicyResult {
  allowed: boolean;
  flags: BackupFlag[];
  /** Machine-readable reason, set only when `allowed` is false. */
  reason?:
    | "BACKUP_ELIGIBLE_NOT_ALLOWED"
    | "BACKED_UP_NOT_ALLOWED"
    | "MULTI_DEVICE_NOT_ALLOWED";
}

export function isStrictSingleDevice(state: {
  deviceType?: CredentialDeviceType | string;
  backupEligible: boolean;
  backedUp: boolean;
}): boolean {
  const isSingleDevice = state.deviceType === undefined || state.deviceType === "singleDevice";
  return isSingleDevice && !state.backupEligible && !state.backedUp;
}

/**
 * Under strict single-device enforcement, omit cross-device `hybrid` transport so
 * other browsers/phones are instructed to use local `internal` platform keys only.
 */
export function restrictTransportsForPolicy(
  transports: string[] | undefined,
  policy: BackupPolicy
): string[] {
  const list = transports ?? [];
  if (policy !== "enforce") {
    return list;
  }
  const withoutHybrid = list.filter((t) => t === "internal");
  return withoutHybrid.length > 0 ? withoutHybrid : ["internal"];
}

export function evaluateBackupPolicy(
  policy: BackupPolicy,
  state: {
    deviceType?: CredentialDeviceType | string;
    backupEligible: boolean;
    backedUp: boolean;
  }
): BackupPolicyResult {
  if (policy === "off") {
    return { allowed: true, flags: [] };
  }

  const flags: BackupFlag[] = [];
  if (state.backupEligible || state.deviceType === "multiDevice") {
    flags.push("BACKUP_ELIGIBLE");
  }
  if (state.backedUp) flags.push("BACKED_UP");

  if (policy === "enforce") {
    if (state.backupEligible) {
      return { allowed: false, flags, reason: "BACKUP_ELIGIBLE_NOT_ALLOWED" };
    }
    if (state.deviceType !== undefined && state.deviceType !== "singleDevice") {
      return { allowed: false, flags, reason: "MULTI_DEVICE_NOT_ALLOWED" };
    }
    if (state.backedUp) {
      return { allowed: false, flags, reason: "BACKED_UP_NOT_ALLOWED" };
    }
  }
  return { allowed: true, flags };
}
