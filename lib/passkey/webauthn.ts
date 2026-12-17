// lib/passkey/webauthn.ts
//
// Thin, policy-enforcing wrapper around @simplewebauthn/server. Everything here is stateless (no
// database): callers pass in the stored challenge / credential and get back a normalised result.
//
// What the wrapper adds on top of the library:
//   • RP ID and origin always come from validated server config - never from the request.
//   • User verification (biometric / device PIN) is REQUIRED, user presence is required.
//   • Only ES256 / RS256 credentials are accepted; attestation is "none" (we do not rely on
//     attestation - see the limitations notes: platform authenticators rarely provide anything
//     usable, and it would not prove a credential is device-bound).
//   • The credential ID in an assertion must equal the stored credential's ID before any
//     signature work happens (ownership check).
//   • Library exceptions are turned into { ok: false, reason } - callers show one generic message
//     and put the reason/detail in the audit log only.
//   • Counter regression (a cloned or replayed authenticator) is rejected by the library; counters
//     that stay at 0 (many platform authenticators never count) are accepted.
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import {
  RESIDENT_KEY_REQUIREMENT,
  SUPPORTED_ALGORITHM_IDS,
  WEBAUTHN_TIMEOUT_MS,
  type WebAuthnConfig,
} from "@/lib/passkey/config";
import { base64UrlToBytes, bytesToBase64Url, isBase64Url } from "@/lib/passkey/encoding";

/** Refuse absurdly large client payloads before parsing them (a real response is ~1-2 KB). */
const MAX_RESPONSE_JSON_BYTES = 16 * 1024;

function oversized(response: unknown): boolean {
  try {
    return JSON.stringify(response).length > MAX_RESPONSE_JSON_BYTES;
  } catch {
    return true;
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 200) : "unknown error";
}

/* ───────────────────────────── options ───────────────────────────── */

export interface CredentialDescriptor {
  credentialId: string;
  transports?: string[];
}

function toDescriptors(list: CredentialDescriptor[]) {
  return list.map((c) => ({
    id: c.credentialId,
    transports: (c.transports ?? []) as AuthenticatorTransportFuture[],
  }));
}

export async function buildRegistrationOptions(input: {
  config: WebAuthnConfig;
  /** Opaque, stable per-student handle (the student's database id is fine - it is not secret). */
  studentId: string;
  userName: string;
  userDisplayName: string;
  /** Credentials the student already holds, so the phone refuses to enrol the same key twice. */
  excludeCredentials?: CredentialDescriptor[];
}): Promise<PublicKeyCredentialCreationOptionsJSON> {
  return generateRegistrationOptions({
    rpName: input.config.rpName,
    rpID: input.config.rpID,
    userName: input.userName,
    userDisplayName: input.userDisplayName,
    userID: new Uint8Array(Buffer.from(input.studentId, "utf8")),
    timeout: WEBAUTHN_TIMEOUT_MS,
    attestationType: "none",
    excludeCredentials: toDescriptors(input.excludeCredentials ?? []),
    supportedAlgorithmIDs: SUPPORTED_ALGORITHM_IDS,
    authenticatorSelection: {
      residentKey: RESIDENT_KEY_REQUIREMENT,
      userVerification: "required",
    },
    // Asks for the phone's own authenticator (platform attachment + "client-device" hint).
    preferredAuthenticatorType: "localDevice",
  });
}

export async function buildAuthenticationOptions(input: {
  config: WebAuthnConfig;
  /** Only the student's approved credential(s) - the phone is told which key to use. */
  allowCredentials: CredentialDescriptor[];
}): Promise<PublicKeyCredentialRequestOptionsJSON> {
  if (input.allowCredentials.length === 0) {
    throw new TypeError("Authentication options require at least one approved credential.");
  }
  return generateAuthenticationOptions({
    rpID: input.config.rpID,
    allowCredentials: toDescriptors(input.allowCredentials),
    userVerification: "required",
    timeout: WEBAUTHN_TIMEOUT_MS,
  });
}

/* ─────────────────────────── registration ─────────────────────────── */

export interface VerifiedRegistration {
  credentialId: string;
  /** base64url COSE public key */
  publicKey: string;
  counter: number;
  transports: string[];
  deviceType: "singleDevice" | "multiDevice";
  backupEligible: boolean;
  backedUp: boolean;
  aaguid: string;
  attestationFormat: string;
  userVerified: boolean;
}

export type RegistrationVerification =
  | { ok: true; credential: VerifiedRegistration }
  | { ok: false; reason: "MALFORMED" | "NOT_VERIFIED" | "VERIFICATION_FAILED"; detail?: string };

export async function verifyRegistration(input: {
  config: WebAuthnConfig;
  response: RegistrationResponseJSON;
  /** The stored challenge document's value (never anything supplied by the client). */
  expectedChallenge: string;
}): Promise<RegistrationVerification> {
  if (!input.response || typeof input.response !== "object" || oversized(input.response)) {
    return { ok: false, reason: "MALFORMED" };
  }

  try {
    const result = await verifyRegistrationResponse({
      response: input.response,
      expectedChallenge: input.expectedChallenge,
      expectedOrigin: input.config.origins,
      expectedRPID: input.config.rpID,
      requireUserPresence: true,
      requireUserVerification: true,
      supportedAlgorithmIDs: SUPPORTED_ALGORITHM_IDS,
    });

    if (!result.verified || !result.registrationInfo) {
      return { ok: false, reason: "NOT_VERIFIED" };
    }
    const info = result.registrationInfo;
    if (!info.userVerified || !isBase64Url(info.credential.id)) {
      return { ok: false, reason: "NOT_VERIFIED" };
    }

    return {
      ok: true,
      credential: {
        credentialId: info.credential.id,
        publicKey: bytesToBase64Url(info.credential.publicKey),
        counter: info.credential.counter,
        transports: (info.credential.transports ?? []).map(String),
        deviceType: info.credentialDeviceType,
        backupEligible: info.credentialDeviceType === "multiDevice",
        backedUp: info.credentialBackedUp,
        aaguid: info.aaguid,
        attestationFormat: info.fmt,
        userVerified: info.userVerified,
      },
    };
  } catch (error) {
    return { ok: false, reason: "VERIFICATION_FAILED", detail: describe(error) };
  }
}

/* ─────────────────────────── authentication ─────────────────────────── */

export interface StoredCredential {
  credentialId: string;
  /** base64url COSE public key */
  publicKey: string;
  counter: number;
  transports?: string[];
}

export interface VerifiedAssertion {
  newCounter: number;
  deviceType: "singleDevice" | "multiDevice";
  backupEligible: boolean;
  backedUp: boolean;
  userVerified: boolean;
}

export type AssertionVerification =
  | { ok: true; assertion: VerifiedAssertion }
  | {
      ok: false;
      reason: "MALFORMED" | "CREDENTIAL_MISMATCH" | "NOT_VERIFIED" | "VERIFICATION_FAILED";
      detail?: string;
    };

export async function verifyAssertion(input: {
  config: WebAuthnConfig;
  response: AuthenticationResponseJSON;
  expectedChallenge: string;
  /** The student's stored approved credential, loaded server-side. */
  credential: StoredCredential;
}): Promise<AssertionVerification> {
  const { response, credential } = input;
  if (!response || typeof response !== "object" || oversized(response)) {
    return { ok: false, reason: "MALFORMED" };
  }
  // Ownership: the credential the phone used must be exactly the one we have on file.
  if (typeof response.id !== "string" || response.id !== credential.credentialId) {
    return { ok: false, reason: "CREDENTIAL_MISMATCH" };
  }

  try {
    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: input.expectedChallenge,
      expectedOrigin: input.config.origins,
      expectedRPID: input.config.rpID,
      requireUserVerification: true,
      credential: {
        id: credential.credentialId,
        publicKey: base64UrlToBytes(credential.publicKey),
        counter: credential.counter,
        transports: (credential.transports ?? []) as AuthenticatorTransportFuture[],
      },
    });

    if (!result.verified || !result.authenticationInfo.userVerified) {
      return { ok: false, reason: "NOT_VERIFIED" };
    }
    const info = result.authenticationInfo;
    return {
      ok: true,
      assertion: {
        newCounter: info.newCounter,
        deviceType: info.credentialDeviceType,
        backupEligible: info.credentialDeviceType === "multiDevice",
        backedUp: info.credentialBackedUp,
        userVerified: info.userVerified,
      },
    };
  } catch (error) {
    return { ok: false, reason: "VERIFICATION_FAILED", detail: describe(error) };
  }
}
