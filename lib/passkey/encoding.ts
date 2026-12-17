// lib/passkey/encoding.ts
//
// base64url helpers. WebAuthn identifiers and keys cross the wire / the database as base64url
// strings; only strictly valid input is accepted.

const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;

/** Credential IDs are at most 1023 bytes (~1364 chars); this is a generous upper bound. */
const MAX_BASE64URL_LENGTH = 4096;

export function isBase64Url(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_BASE64URL_LENGTH && BASE64URL_RE.test(value);
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64url");
}

/** Returns a fresh Uint8Array (own ArrayBuffer). Throws on anything that is not valid base64url. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  if (!isBase64Url(value)) {
    throw new TypeError("Invalid base64url value.");
  }
  return new Uint8Array(Buffer.from(value, "base64url"));
}
