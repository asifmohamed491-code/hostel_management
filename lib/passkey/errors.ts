// lib/passkey/errors.ts
//
// One error type for every expected passkey failure. `code` is a stable machine-readable value,
// `status` the HTTP status, `message` text that is safe to show to the caller. Anything else that
// is thrown is treated as an unexpected error and answered with a generic 500.
export type PasskeyErrorCode =
  | "NOT_AUTHENTICATED"
  | "FORBIDDEN"
  | "ORIGIN_REQUIRED"
  | "ORIGIN_NOT_ALLOWED"
  | "INVALID_REQUEST"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "STUDENT_NOT_FOUND"
  | "CREDENTIAL_NOT_FOUND"
  | "AUTHORIZATION_NOT_FOUND"
  | "ID_NOT_VERIFIED"
  | "SELF_ACTION_FORBIDDEN"
  | "HAS_ACTIVE_CREDENTIAL"
  | "NO_ACTIVE_CREDENTIAL"
  | "AUTHORIZATION_ALREADY_OPEN"
  | "NOT_AUTHORIZED"
  | "INVALID_STATE"
  | "REGISTRATION_FAILED"
  | "REGISTRATION_POLICY"
  | "PASSKEY_REQUIRED"
  | "PASSKEY_NOT_ENROLLED"
  | "PASSKEY_PENDING_APPROVAL"
  | "PASSKEY_VERIFICATION_FAILED"
  | "AUDIT_FAILED"
  | "PASSKEY_NOT_CONFIGURED";

export class PasskeyServiceError extends Error {
  constructor(
    readonly code: PasskeyErrorCode,
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = "PasskeyServiceError";
  }
}
