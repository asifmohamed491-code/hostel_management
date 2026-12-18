// tests/passkey/helpers/test-env.ts
//
// MUST be the first import of every DB/route test file: it sets the environment that lib/jwt.ts,
// lib/mongodb.ts and lib/passkey/config.ts read when they are first imported.
//
// Each test file gets its OWN database (<TEST_MONGODB_URI db name>_<suffix>) because node:test runs
// files in parallel and each file drops its database when it finishes. Every database name still
// contains "test", which is the safety rule the scripts in /scripts also follow.
export const RP_ID = "oasys.example.edu";
export const ORIGIN = "https://oasys.example.edu";

process.env.JWT_SECRET = process.env.JWT_SECRET || "oasys-passkey-test-secret-not-for-production";
process.env.WEBAUTHN_RP_ID = RP_ID;
process.env.WEBAUTHN_ORIGIN = ORIGIN;
process.env.WEBAUTHN_RP_NAME = "OASYS Test";
delete process.env.PASSKEY_BE_POLICY;
delete process.env.PASSKEY_ENFORCEMENT;

const BASE_URI = process.env.TEST_MONGODB_URI;

/** The connection string for one test file's private database, or undefined when not configured. */
export function testDbUri(suffix: string): string | undefined {
  if (!BASE_URI) return undefined;
  const url = new URL(BASE_URI);
  const base = url.pathname.replace(/^\//, "") || "oasys_passkey_test";
  url.pathname = `/${base}_${suffix}`;
  return url.toString();
}

/** `false` when the suite may run, otherwise the reason it is skipped. Also points MONGODB_URI at it. */
export function dbSkipReason(suffix: string): string | false {
  const uri = testDbUri(suffix);
  if (!uri) return "TEST_MONGODB_URI is not set";
  const name = new URL(uri).pathname.replace(/^\//, "");
  if (!/test/i.test(name)) return `database "${name}" does not look like a test database`;
  process.env.MONGODB_URI = uri;
  return false;
}
// test