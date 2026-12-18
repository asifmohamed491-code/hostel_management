// lib/passkey/config.ts
//
// Passkey (WebAuthn) configuration, read from environment variables and validated.
//
//   WEBAUTHN_RP_ID        e.g. "oasys.example.edu"   (registrable domain suffix of every origin)
//   WEBAUTHN_ORIGIN       e.g. "https://oasys.example.edu"   (comma-separated for several)
//   WEBAUTHN_RP_NAME      display name shown by the phone (default "OASYS Hostel")
//   PASSKEY_ENFORCEMENT   off | enrolled | all          (default: off)
//   PASSKEY_BE_POLICY     off | flag | enforce          (default: flag)
//
// Fail-closed rules:
//   • Missing/invalid WebAuthn settings throw PasskeyConfigError - callers must answer 503 and
//     must NOT fall back to a weaker check.
//   • A non-empty but unrecognised PASSKEY_ENFORCEMENT value is treated as "all" (strictest), so a
//     typo can never silently switch the protection off. It is logged loudly.
//   • An unrecognised PASSKEY_BE_POLICY falls back to the approved default "flag" (never to
//     "enforce": backup-eligibility enforcement must be a deliberate decision after real
//     Android/iOS device testing).

export type PasskeyEnforcement = "off" | "enrolled" | "all";
export type BackupPolicy = "off" | "flag" | "enforce";

/** Browser-side WebAuthn ceremony timeout. */
export const WEBAUTHN_TIMEOUT_MS = 60_000;
/** Lifetime of a registration / authentication challenge. Single use, consumed atomically. */
export const CHALLENGE_TTL_MS = 90_000;
/** How long a Warden's registration authorization stays usable. */
export const REGISTRATION_AUTHORIZATION_TTL_MS = 15 * 60_000;

/** COSE algorithms accepted: ES256 (phones, most platforms) and RS256 (Windows Hello). */
export const SUPPORTED_ALGORITHM_IDS: number[] = [-7, -257];

/**
 * "discouraged" asks for a non-discoverable credential, which is the least likely to be offered
 * for cloud sync / cross-device use. Platforms may ignore it (iOS always creates synced passkeys),
 * which is exactly why backup-eligibility flags are recorded and shown to the Warden.
 */
export const RESIDENT_KEY_REQUIREMENT = "discouraged" as const;

/**
 * Per-user limits. All passkey endpoints are authenticated, so the per-user key is the real
 * limiter. The per-IP backstop is deliberately high: a whole hostel shares one NAT address.
 */
export const PASSKEY_RATE_LIMITS = {
  registrationOptions: { limit: 5, windowMs: 10 * 60_000 },
  registrationVerify: { limit: 10, windowMs: 10 * 60_000 },
  attendanceChallenge: { limit: 10, windowMs: 5 * 60_000 },
  attendanceVerify: { limit: 10, windowMs: 5 * 60_000 },
  wardenActions: { limit: 120, windowMs: 5 * 60_000 },
  read: { limit: 120, windowMs: 5 * 60_000 },
  perIpBackstop: { limit: 1000, windowMs: 5 * 60_000 },
} as const;

type Env = Record<string, string | undefined>;

export interface EnforcementConfig {
  mode: PasskeyEnforcement;
  /** true when the variable was set to something unrecognised (mode is then the strict "all") */
  misconfigured: boolean;
}

export function parsePasskeyEnforcement(raw: string | undefined): EnforcementConfig {
  const value = raw?.trim().toLowerCase();
  if (!value) return { mode: "off", misconfigured: false };
  if (value === "off" || value === "enrolled" || value === "all") {
    return { mode: value, misconfigured: false };
  }
  return { mode: "all", misconfigured: true };
}

export function getPasskeyEnforcement(env: Env = process.env): EnforcementConfig {
  const result = parsePasskeyEnforcement(env.PASSKEY_ENFORCEMENT);
  if (result.misconfigured) {
    console.error(
      `PASSKEY_ENFORCEMENT has an unrecognised value; treating it as "all" (strictest). Valid values: off | enrolled | all.`
    );
  }
  return result;
}

export interface BackupPolicyConfig {
  policy: BackupPolicy;
  /** true when the variable was set to something unrecognised (policy is then the default "flag") */
  misconfigured: boolean;
}

export function parseBackupPolicy(raw: string | undefined): BackupPolicyConfig {
  const value = raw?.trim().toLowerCase();
  if (!value) return { policy: "flag", misconfigured: false };
  if (value === "off" || value === "flag" || value === "enforce") {
    return { policy: value, misconfigured: false };
  }
  return { policy: "flag", misconfigured: true };
}

export function getBackupPolicy(env: Env = process.env): BackupPolicyConfig {
  const result = parseBackupPolicy(env.PASSKEY_BE_POLICY);
  if (result.misconfigured) {
    console.error(
      `PASSKEY_BE_POLICY has an unrecognised value; using the default "flag". Valid values: off | flag | enforce.`
    );
  }
  return result;
}

export interface WebAuthnConfig {
  rpID: string;
  rpName: string;
  /** Exact origins (scheme + host + port) a WebAuthn response may come from. */
  origins: string[];
}

export class PasskeyConfigError extends Error {
  readonly code = "PASSKEY_NOT_CONFIGURED";
  constructor(message: string) {
    super(message);
    this.name = "PasskeyConfigError";
  }
}

function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost";
}

export function parseWebAuthnConfig(env: Env): WebAuthnConfig {
  const rpID = env.WEBAUTHN_RP_ID?.trim().toLowerCase() ?? "";
  const rawOrigins = env.WEBAUTHN_ORIGIN?.trim() ?? "";

  if (!rpID || !rawOrigins) {
    throw new PasskeyConfigError("WEBAUTHN_RP_ID and WEBAUTHN_ORIGIN must both be set.");
  }
  // An RP ID is a bare domain: no scheme, port, path or whitespace.
  if (!/^[a-z0-9.-]+$/.test(rpID) || rpID.startsWith(".") || rpID.endsWith(".")) {
    throw new PasskeyConfigError("WEBAUTHN_RP_ID must be a bare domain such as oasys.example.edu.");
  }
  if (!rpID.includes(".") && !isLocalHostname(rpID)) {
    throw new PasskeyConfigError("WEBAUTHN_RP_ID must be a full domain name (or localhost for development).");
  }

  const origins: string[] = [];
  for (const entry of rawOrigins.split(",")) {
    const candidate = entry.trim();
    if (!candidate) continue;

    let url: URL;
    try {
      url = new URL(candidate);
    } catch {
      throw new PasskeyConfigError(`WEBAUTHN_ORIGIN contains an invalid URL.`);
    }

    const secure = url.protocol === "https:";
    const localDev = url.protocol === "http:" && isLocalHostname(url.hostname);
    if (!secure && !localDev) {
      throw new PasskeyConfigError("WEBAUTHN_ORIGIN must use https (http is allowed only for localhost).");
    }
    const hostMatches = url.hostname === rpID || url.hostname.endsWith(`.${rpID}`);
    if (!hostMatches) {
      throw new PasskeyConfigError("Every WEBAUTHN_ORIGIN host must equal WEBAUTHN_RP_ID or be a subdomain of it.");
    }
    origins.push(url.origin);
  }

  if (origins.length === 0) {
    throw new PasskeyConfigError("WEBAUTHN_ORIGIN must contain at least one origin.");
  }

  return {
    rpID,
    rpName: env.WEBAUTHN_RP_NAME?.trim() || "OASYS Hostel",
    origins: Array.from(new Set(origins)),
  };
}

export function getWebAuthnConfig(env: Env = process.env): WebAuthnConfig {
  return parseWebAuthnConfig(env);
}

export function configErrorMessageForRole(role?: "student" | "warden" | "super_admin"): string {
  if (role === "warden" || role === "super_admin") {
    return "Passkeys are not configured on the server. Set WEBAUTHN_RP_ID and WEBAUTHN_ORIGIN in your environment variables and restart the app.";
  }
  return "Passkeys are not available right now. Please contact the Warden.";
}
