// tests/passkey/webauthn.test.ts
//
// Unit tests for the passkey building blocks that need NO database: WebAuthn verification (with a
// software authenticator producing real signatures), policy, configuration, status lifecycle and
// sanitisation. Run with:  npm run test:passkey
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";

import {
  parseWebAuthnConfig,
  parsePasskeyEnforcement,
  parseBackupPolicy,
  PasskeyConfigError,
  type WebAuthnConfig,
} from "../../lib/passkey/config";
import {
  buildAuthenticationOptions,
  buildRegistrationOptions,
  verifyAssertion,
  verifyRegistration,
  type StoredCredential,
} from "../../lib/passkey/webauthn";
import { evaluateBackupPolicy, restrictTransportsForPolicy } from "../../lib/passkey/backup-policy";
import { canTransition, isActiveStatus, statusPatch, CREDENTIAL_STATUSES } from "../../lib/passkey/credential-status";
import { base64UrlToBytes, bytesToBase64Url, isBase64Url } from "../../lib/passkey/encoding";
import { sanitizeAuditInput, sanitizeAuditMeta } from "../../lib/passkey/audit";
import { computeWindow, getClientIp } from "../../lib/rate-limit";
import { VirtualAuthenticator } from "./helpers/virtual-authenticator";
import { PasskeyCredential } from "../../models/PasskeyCredential";
import { PasskeyRegistrationAuthorization } from "../../models/PasskeyRegistrationAuthorization";
import { PasskeyChallenge } from "../../models/PasskeyChallenge";
import { PasskeyAuditLog } from "../../models/PasskeyAuditLog";
import { RateLimitBucket } from "../../models/RateLimitBucket";

const RP_ID = "oasys.example.edu";
const ORIGIN = "https://oasys.example.edu";
const config: WebAuthnConfig = parseWebAuthnConfig({ WEBAUTHN_RP_ID: RP_ID, WEBAUTHN_ORIGIN: ORIGIN });
const STUDENT_ID = "65a000000000000000000001";

async function freshRegistrationChallenge(): Promise<string> {
  const options = await buildRegistrationOptions({
    config,
    studentId: STUDENT_ID,
    userName: "student@example.edu",
    userDisplayName: "Test Student",
  });
  return options.challenge;
}

async function freshAuthenticationChallenge(credentialId: string): Promise<string> {
  const options = await buildAuthenticationOptions({ config, allowCredentials: [{ credentialId }] });
  return options.challenge;
}

/** Registers `authenticator` successfully and returns what the server would store. */
async function enrol(authenticator: VirtualAuthenticator): Promise<StoredCredential> {
  const challenge = await freshRegistrationChallenge();
  const result = await verifyRegistration({
    config,
    expectedChallenge: challenge,
    response: authenticator.createRegistration({ challenge }),
  });
  assert.equal(result.ok, true, "registration should succeed");
  if (!result.ok) throw new Error("unreachable");
  return {
    credentialId: result.credential.credentialId,
    publicKey: result.credential.publicKey,
    counter: result.credential.counter,
    transports: result.credential.transports,
  };
}

function newPhone(extra: Partial<ConstructorParameters<typeof VirtualAuthenticator>[0]> = {}) {
  return new VirtualAuthenticator({ rpId: RP_ID, origin: ORIGIN, ...extra });
}

describe("options", () => {
  test("registration options: platform authenticator, UV required, no attestation, ES256/RS256 only", async () => {
    const existing = newPhone().credentialIdB64u;
    const options = await buildRegistrationOptions({
      config,
      studentId: STUDENT_ID,
      userName: "s@example.edu",
      userDisplayName: "S",
      excludeCredentials: [{ credentialId: existing, transports: ["internal"] }],
    });
    assert.equal(options.rp.id, RP_ID);
    assert.equal(options.attestation, "none");
    assert.equal(options.authenticatorSelection?.userVerification, "required");
    assert.equal(options.authenticatorSelection?.authenticatorAttachment, "platform");
    assert.equal(options.authenticatorSelection?.residentKey, "discouraged");
    assert.deepEqual(options.pubKeyCredParams.map((p) => p.alg).sort(), [-257, -7]);
    assert.equal(options.excludeCredentials?.[0]?.id, existing);
    assert.ok(Buffer.from(options.challenge, "base64url").length >= 32, "challenge has at least 256 bits");
  });

  test("challenges are unique per call", async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) seen.add(await freshRegistrationChallenge());
    assert.equal(seen.size, 50);
  });

  test("authentication options only allow the listed credential and require UV", async () => {
    const id = newPhone().credentialIdB64u;
    const options = await buildAuthenticationOptions({ config, allowCredentials: [{ credentialId: id }] });
    assert.equal(options.rpId, RP_ID);
    assert.equal(options.userVerification, "required");
    assert.deepEqual(options.allowCredentials?.map((c) => c.id), [id]);
  });

  test("authentication options refuse an empty credential list", async () => {
    await assert.rejects(buildAuthenticationOptions({ config, allowCredentials: [] }));
  });
});

describe("registration verification", () => {
  test("valid registration is accepted and normalised (single-device credential)", async () => {
    const phone = newPhone();
    const challenge = await freshRegistrationChallenge();
    const result = await verifyRegistration({ config, expectedChallenge: challenge, response: phone.createRegistration({ challenge }) });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.credential.credentialId, phone.credentialIdB64u);
    assert.equal(result.credential.deviceType, "singleDevice");
    assert.equal(result.credential.backupEligible, false);
    assert.equal(result.credential.backedUp, false);
    assert.equal(result.credential.userVerified, true);
    assert.equal(result.credential.attestationFormat, "none");
    assert.ok(isBase64Url(result.credential.publicKey));
  });

  test("backup flags are captured: BE=1/BS=1 → multiDevice + backedUp", async () => {
    const phone = newPhone({ backupEligible: true, backedUp: true });
    const challenge = await freshRegistrationChallenge();
    const result = await verifyRegistration({ config, expectedChallenge: challenge, response: phone.createRegistration({ challenge }) });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.credential.deviceType, "multiDevice");
    assert.equal(result.credential.backupEligible, true);
    assert.equal(result.credential.backedUp, true);
  });

  test("wrong challenge is rejected", async () => {
    const phone = newPhone();
    const challenge = await freshRegistrationChallenge();
    const other = await freshRegistrationChallenge();
    const result = await verifyRegistration({ config, expectedChallenge: other, response: phone.createRegistration({ challenge }) });
    assert.equal(result.ok, false);
  });

  test("registration from a foreign origin is rejected", async () => {
    const phone = newPhone();
    const challenge = await freshRegistrationChallenge();
    const result = await verifyRegistration({
      config,
      expectedChallenge: challenge,
      response: phone.createRegistration({ challenge, origin: "https://evil.example.com" }),
    });
    assert.equal(result.ok, false);
  });

  test("registration bound to a different RP ID is rejected", async () => {
    const phone = newPhone();
    const challenge = await freshRegistrationChallenge();
    const result = await verifyRegistration({
      config,
      expectedChallenge: challenge,
      response: phone.createRegistration({ challenge, rpId: "evil.example.com" }),
    });
    assert.equal(result.ok, false);
  });

  test("registration without user verification is rejected", async () => {
    const phone = newPhone();
    const challenge = await freshRegistrationChallenge();
    const result = await verifyRegistration({
      config,
      expectedChallenge: challenge,
      response: phone.createRegistration({ challenge, userVerified: false }),
    });
    assert.equal(result.ok, false);
  });

  test("a webauthn.get response cannot be used as a registration", async () => {
    const phone = newPhone();
    const challenge = await freshRegistrationChallenge();
    const result = await verifyRegistration({
      config,
      expectedChallenge: challenge,
      response: phone.createRegistration({ challenge, clientDataType: "webauthn.get" }),
    });
    assert.equal(result.ok, false);
  });

  test("malformed and oversized payloads are rejected without throwing", async () => {
    const challenge = await freshRegistrationChallenge();
    const junk = await verifyRegistration({ config, expectedChallenge: challenge, response: { nope: true } as never });
    assert.equal(junk.ok, false);
    const huge = newPhone().createRegistration({ challenge });
    (huge.response as { clientDataJSON: string }).clientDataJSON = "A".repeat(20_000);
    const big = await verifyRegistration({ config, expectedChallenge: challenge, response: huge });
    assert.deepEqual(big, { ok: false, reason: "MALFORMED" });
  });
});

describe("assertion verification (attendance)", () => {
  test("approved phone: valid assertion succeeds and reports the new counter", async () => {
    const phone = newPhone();
    const stored = await enrol(phone);
    const challenge = await freshAuthenticationChallenge(stored.credentialId);
    const result = await verifyAssertion({ config, expectedChallenge: challenge, credential: stored, response: phone.createAssertion({ challenge }) });
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(result.assertion.newCounter, 1);
    assert.equal(result.assertion.userVerified, true);
    assert.equal(result.assertion.backupEligible, false);
  });

  test("a different phone (unregistered key) cannot authenticate as the student", async () => {
    const studentPhone = newPhone();
    const stored = await enrol(studentPhone);
    const otherPhone = newPhone(); // Student B's phone: never enrolled for this account
    const challenge = await freshAuthenticationChallenge(stored.credentialId);
    const result = await verifyAssertion({ config, expectedChallenge: challenge, credential: stored, response: otherPhone.createAssertion({ challenge }) });
    assert.deepEqual(result.ok, false);
    if (!result.ok) assert.equal(result.reason, "CREDENTIAL_MISMATCH");
  });

  test("attacker claims the real credential ID but signs with their own key → invalid signature", async () => {
    const studentPhone = newPhone();
    const stored = await enrol(studentPhone);
    const attackerKey = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
    const challenge = await freshAuthenticationChallenge(stored.credentialId);
    const forged = studentPhone.createAssertion({ challenge, signWith: attackerKey });
    const result = await verifyAssertion({ config, expectedChallenge: challenge, credential: stored, response: forged });
    assert.equal(result.ok, false);
    // The library reports a bad signature either as verified:false or by throwing; both are rejections.
    if (!result.ok) assert.ok(["NOT_VERIFIED", "VERIFICATION_FAILED"].includes(result.reason));
  });

  test("another student's credential cannot satisfy this student's record", async () => {
    const phoneA = newPhone();
    const phoneB = newPhone();
    const storedA = await enrol(phoneA);
    const storedB = await enrol(phoneB);
    const challenge = await freshAuthenticationChallenge(storedA.credentialId);
    // B's valid assertion, checked against A's stored credential
    const result = await verifyAssertion({ config, expectedChallenge: challenge, credential: storedA, response: phoneB.createAssertion({ challenge }) });
    assert.equal(result.ok, false);
    // and the reverse pairing: B's id with A's key material
    const mixed: StoredCredential = { ...storedB, publicKey: storedA.publicKey };
    const result2 = await verifyAssertion({ config, expectedChallenge: challenge, credential: mixed, response: phoneB.createAssertion({ challenge }) });
    assert.equal(result2.ok, false);
  });

  test("wrong challenge is rejected", async () => {
    const phone = newPhone();
    const stored = await enrol(phone);
    const challenge = await freshAuthenticationChallenge(stored.credentialId);
    const other = await freshAuthenticationChallenge(stored.credentialId);
    const result = await verifyAssertion({ config, expectedChallenge: other, credential: stored, response: phone.createAssertion({ challenge }) });
    assert.equal(result.ok, false);
  });

  test("assertion from a foreign origin (phishing page) is rejected", async () => {
    const phone = newPhone();
    const stored = await enrol(phone);
    const challenge = await freshAuthenticationChallenge(stored.credentialId);
    const result = await verifyAssertion({
      config,
      expectedChallenge: challenge,
      credential: stored,
      response: phone.createAssertion({ challenge, origin: "https://evil.example.com" }),
    });
    assert.equal(result.ok, false);
  });

  test("assertion for a different RP ID is rejected", async () => {
    const phone = newPhone();
    const stored = await enrol(phone);
    const challenge = await freshAuthenticationChallenge(stored.credentialId);
    const result = await verifyAssertion({
      config,
      expectedChallenge: challenge,
      credential: stored,
      response: phone.createAssertion({ challenge, rpId: "evil.example.com" }),
    });
    assert.equal(result.ok, false);
  });

  test("assertion without user verification (no biometric / PIN) is rejected", async () => {
    const phone = newPhone();
    const stored = await enrol(phone);
    const challenge = await freshAuthenticationChallenge(stored.credentialId);
    const result = await verifyAssertion({
      config,
      expectedChallenge: challenge,
      credential: stored,
      response: phone.createAssertion({ challenge, userVerified: false }),
    });
    assert.equal(result.ok, false);
  });

  test("tampered signature and tampered authenticator data are rejected", async () => {
    const phone = newPhone();
    const stored = await enrol(phone);
    const challenge = await freshAuthenticationChallenge(stored.credentialId);

    const badSig = phone.createAssertion({ challenge });
    const sig = Buffer.from(badSig.response.signature, "base64url");
    sig[sig.length - 1] = (sig[sig.length - 1] ?? 0) ^ 0xff;
    badSig.response.signature = sig.toString("base64url");
    assert.equal((await verifyAssertion({ config, expectedChallenge: challenge, credential: stored, response: badSig })).ok, false);

    const badAuth = phone.createAssertion({ challenge });
    const auth = Buffer.from(badAuth.response.authenticatorData, "base64url");
    auth[auth.length - 1] = (auth[auth.length - 1] ?? 0) ^ 0xff; // flip a counter bit after signing
    badAuth.response.authenticatorData = auth.toString("base64url");
    assert.equal((await verifyAssertion({ config, expectedChallenge: challenge, credential: stored, response: badAuth })).ok, false);
  });

  test("a registration response cannot be replayed as an assertion type", async () => {
    const phone = newPhone();
    const stored = await enrol(phone);
    const challenge = await freshAuthenticationChallenge(stored.credentialId);
    const wrongType = phone.createAssertion({ challenge, clientDataType: "webauthn.create" });
    assert.equal((await verifyAssertion({ config, expectedChallenge: challenge, credential: stored, response: wrongType })).ok, false);
  });

  describe("signature counter", () => {
    test("counter must strictly increase: replayed/regressed counters are rejected", async () => {
      const phone = newPhone({ counter: 4 });
      const stored = await enrol(phone); // registered at counter 4
      assert.equal(stored.counter, 4);

      const c1 = await freshAuthenticationChallenge(stored.credentialId);
      const first = await verifyAssertion({ config, expectedChallenge: c1, credential: stored, response: phone.createAssertion({ challenge: c1 }) });
      assert.equal(first.ok && first.assertion.newCounter, 5);

      // server stored 5; an authenticator that now reports 3 (cloned) or 5 (replay) must fail
      const after: StoredCredential = { ...stored, counter: 5 };
      for (const bad of [3, 5]) {
        const c = await freshAuthenticationChallenge(stored.credentialId);
        const r = await verifyAssertion({ config, expectedChallenge: c, credential: after, response: phone.createAssertion({ challenge: c, counter: bad }) });
        assert.equal(r.ok, false, `counter ${bad} must be rejected`);
      }
      const c = await freshAuthenticationChallenge(stored.credentialId);
      const ok = await verifyAssertion({ config, expectedChallenge: c, credential: after, response: phone.createAssertion({ challenge: c, counter: 6 }) });
      assert.equal(ok.ok, true);
    });

    test("authenticators that always report counter 0 are accepted", async () => {
      const phone = newPhone({ zeroCounter: true });
      const stored = await enrol(phone);
      for (let i = 0; i < 3; i++) {
        const challenge = await freshAuthenticationChallenge(stored.credentialId);
        const result = await verifyAssertion({ config, expectedChallenge: challenge, credential: stored, response: phone.createAssertion({ challenge }) });
        assert.equal(result.ok, true);
        if (result.ok) assert.equal(result.assertion.newCounter, 0);
      }
    });

    test("a counting authenticator that suddenly reports 0 is rejected (possible clone)", async () => {
      const phone = newPhone();
      const stored: StoredCredential = { ...(await enrol(phone)), counter: 9 };
      const challenge = await freshAuthenticationChallenge(stored.credentialId);
      const result = await verifyAssertion({ config, expectedChallenge: challenge, credential: stored, response: phone.createAssertion({ challenge, counter: 0 }) });
      assert.equal(result.ok, false);
    });
  });

  test("backup flags on an assertion are reported (BS can change after registration)", async () => {
    const phone = newPhone({ backupEligible: true, backedUp: true });
    const stored = await enrol(phone);
    const challenge = await freshAuthenticationChallenge(stored.credentialId);
    const result = await verifyAssertion({ config, expectedChallenge: challenge, credential: stored, response: phone.createAssertion({ challenge }) });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.assertion.backupEligible, true);
      assert.equal(result.assertion.backedUp, true);
    }
  });
});

describe("backup-eligibility policy", () => {
  const cases = [
    { be: false, bs: false },
    { be: true, bs: false },
    { be: true, bs: true },
  ];

  test("flag (default): never blocks, surfaces flags", () => {
    for (const { be, bs } of cases) {
      const r = evaluateBackupPolicy("flag", { backupEligible: be, backedUp: bs });
      assert.equal(r.allowed, true);
      assert.deepEqual(r.flags, [...(be ? ["BACKUP_ELIGIBLE"] : []), ...(bs ? ["BACKED_UP"] : [])]);
    }
  });

  test("enforce: rejects every backup-eligible, multi-device, or backed-up credential; accepts singleDevice", () => {
    assert.equal(
      evaluateBackupPolicy("enforce", { deviceType: "singleDevice", backupEligible: false, backedUp: false }).allowed,
      true
    );
    const blocked = evaluateBackupPolicy("enforce", {
      deviceType: "multiDevice",
      backupEligible: true,
      backedUp: false,
    });
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.reason, "BACKUP_ELIGIBLE_NOT_ALLOWED");
    assert.equal(
      evaluateBackupPolicy("enforce", { deviceType: "multiDevice", backupEligible: true, backedUp: true }).allowed,
      false
    );

    const multiOnly = evaluateBackupPolicy("enforce", {
      deviceType: "multiDevice",
      backupEligible: false,
      backedUp: false,
    });
    assert.equal(multiOnly.allowed, false);
    assert.equal(multiOnly.reason, "MULTI_DEVICE_NOT_ALLOWED");

    const backedOnly = evaluateBackupPolicy("enforce", {
      deviceType: "singleDevice",
      backupEligible: false,
      backedUp: true,
    });
    assert.equal(backedOnly.allowed, false);
    assert.equal(backedOnly.reason, "BACKED_UP_NOT_ALLOWED");
  });

  test("restrictTransportsForPolicy excludes hybrid under enforce and preserves transports under flag", () => {
    assert.deepEqual(restrictTransportsForPolicy(["hybrid", "internal"], "enforce"), ["internal"]);
    assert.deepEqual(restrictTransportsForPolicy(["hybrid"], "enforce"), ["internal"]);
    assert.deepEqual(restrictTransportsForPolicy(["hybrid", "internal"], "flag"), ["hybrid", "internal"]);
  });

  test("off: no evaluation and no flags", () => {
    assert.deepEqual(evaluateBackupPolicy("off", { backupEligible: true, backedUp: true }), { allowed: true, flags: [] });
  });
});

describe("configuration", () => {
  test("PASSKEY_ENFORCEMENT defaults to off; valid values parse; garbage fails closed to 'all'", () => {
    assert.deepEqual(parsePasskeyEnforcement(undefined), { mode: "off", misconfigured: false });
    assert.deepEqual(parsePasskeyEnforcement("  "), { mode: "off", misconfigured: false });
    assert.equal(parsePasskeyEnforcement("ENROLLED").mode, "enrolled");
    assert.equal(parsePasskeyEnforcement("all").mode, "all");
    assert.deepEqual(parsePasskeyEnforcement("enroled"), { mode: "all", misconfigured: true });
    assert.deepEqual(parsePasskeyEnforcement("true"), { mode: "all", misconfigured: true });
  });

  test("PASSKEY_BE_POLICY defaults to flag; garbage falls back to flag, never to enforce", () => {
    assert.deepEqual(parseBackupPolicy(undefined), { policy: "flag", misconfigured: false });
    assert.equal(parseBackupPolicy("enforce").policy, "enforce");
    assert.equal(parseBackupPolicy("off").policy, "off");
    assert.deepEqual(parseBackupPolicy("strict"), { policy: "flag", misconfigured: true });
  });

  test("WebAuthn config: required, validated, normalised", () => {
    assert.throws(() => parseWebAuthnConfig({}), PasskeyConfigError);
    assert.throws(() => parseWebAuthnConfig({ WEBAUTHN_RP_ID: RP_ID }), PasskeyConfigError);
    assert.throws(() => parseWebAuthnConfig({ WEBAUTHN_ORIGIN: ORIGIN }), PasskeyConfigError);
    // RP ID must be a bare domain
    for (const bad of ["https://oasys.example.edu", "oasys.example.edu:3000", "oasys.example.edu/", "com", ".example.edu"]) {
      assert.throws(() => parseWebAuthnConfig({ WEBAUTHN_RP_ID: bad, WEBAUTHN_ORIGIN: ORIGIN }), PasskeyConfigError, bad);
    }
    // origin must belong to the RP ID
    assert.throws(() => parseWebAuthnConfig({ WEBAUTHN_RP_ID: RP_ID, WEBAUTHN_ORIGIN: "https://evil.com" }), PasskeyConfigError);
    assert.throws(() => parseWebAuthnConfig({ WEBAUTHN_RP_ID: RP_ID, WEBAUTHN_ORIGIN: "https://notoasys.example.edu" }), PasskeyConfigError);
    // https only, except localhost
    assert.throws(() => parseWebAuthnConfig({ WEBAUTHN_RP_ID: RP_ID, WEBAUTHN_ORIGIN: "http://oasys.example.edu" }), PasskeyConfigError);

    const ok = parseWebAuthnConfig({
      WEBAUTHN_RP_ID: "OASYS.example.edu",
      WEBAUTHN_ORIGIN: " https://oasys.example.edu/ , https://app.oasys.example.edu ",
    });
    assert.equal(ok.rpID, "oasys.example.edu");
    assert.deepEqual(ok.origins, ["https://oasys.example.edu", "https://app.oasys.example.edu"]);
    assert.equal(ok.rpName, "OASYS Hostel");

    const dev = parseWebAuthnConfig({ WEBAUTHN_RP_ID: "localhost", WEBAUTHN_ORIGIN: "http://localhost:3000" });
    assert.deepEqual(dev.origins, ["http://localhost:3000"]);
  });

  test("role-specific WebAuthn config messages avoid leaking secrets and guide Wardens clearly", async () => {
    const { configErrorMessageForRole } = await import("../../lib/passkey/config");
    const wardenMsg = configErrorMessageForRole("warden");
    const adminMsg = configErrorMessageForRole("super_admin");
    const studentMsg = configErrorMessageForRole("student");
    assert.match(wardenMsg, /WEBAUTHN_RP_ID/);
    assert.match(adminMsg, /WEBAUTHN_ORIGIN/);
    assert.equal(studentMsg, "Passkeys are not available right now. Please contact the Warden.");
  });
});

describe("credential status lifecycle", () => {
  test("only pending and approved are active", () => {
    assert.deepEqual(CREDENTIAL_STATUSES.filter(isActiveStatus), ["pending_approval", "approved"]);
  });

  test("allowed transitions; rejected and revoked are terminal; approved can only be revoked", () => {
    assert.equal(canTransition("pending_approval", "approved"), true);
    assert.equal(canTransition("pending_approval", "rejected"), true);
    assert.equal(canTransition("pending_approval", "revoked"), true);
    assert.equal(canTransition("approved", "revoked"), true);
    assert.equal(canTransition("approved", "pending_approval"), false);
    assert.equal(canTransition("approved", "rejected"), false);
    for (const from of ["rejected", "revoked"] as const) {
      for (const to of CREDENTIAL_STATUSES) assert.equal(canTransition(from, to), false, `${from} → ${to}`);
    }
  });

  test("statusPatch keeps the `active` marker in step with `status`", () => {
    assert.deepEqual(statusPatch("approved"), { $set: { status: "approved", active: true } });
    assert.deepEqual(statusPatch("pending_approval"), { $set: { status: "pending_approval", active: true } });
    assert.deepEqual(statusPatch("revoked"), { $set: { status: "revoked" }, $unset: { active: "" } });
    assert.deepEqual(statusPatch("rejected"), { $set: { status: "rejected" }, $unset: { active: "" } });
  });
});

describe("encoding, audit sanitising, rate-limit helpers", () => {
  test("base64url round trip and strict validation", () => {
    const bytes = crypto.randomBytes(40);
    assert.deepEqual(Buffer.from(base64UrlToBytes(bytesToBase64Url(bytes))), bytes);
    for (const bad of ["", "a b", "a+b", "a/b", "abc=", "é", "x".repeat(5000)]) assert.equal(isBase64Url(bad), false, bad);
    assert.throws(() => base64UrlToBytes("not valid!"));
  });

  test("audit metadata never keeps secret-looking keys or non-primitive values", () => {
    const clean = sanitizeAuditMeta({
      reason: "ok",
      count: 3,
      flag: true,
      challenge: "SECRET",
      signature: "SECRET",
      publicKey: "SECRET",
      authenticatorData: "SECRET",
      sessionToken: "SECRET",
      nested: { a: 1 },
      list: [1, 2],
      "bad key": "x",
      long: "y".repeat(1000),
    });
    assert.deepEqual(Object.keys(clean ?? {}).sort(), ["count", "flag", "long", "reason"]);
    assert.equal((clean?.long as string).length, 200);
  });

  test("audit input drops invalid ids, caps long text, rejects unknown events", () => {
    const doc = sanitizeAuditInput({
      event: "credential_revoked",
      student: "not-an-object-id",
      actor: "65a000000000000000000002",
      reason: "r".repeat(1000),
      userAgent: "u".repeat(1000),
    });
    assert.equal("student" in doc, false);
    assert.ok("actor" in doc);
    assert.equal((doc.reason as string).length, 300);
    assert.equal((doc.userAgent as string).length, 400);
    assert.throws(() => sanitizeAuditInput({ event: "made_up" as never }));
  });

  test("rate-limit windows are fixed and aligned", () => {
    assert.deepEqual(computeWindow(125_000, 60_000), { start: 120_000, end: 180_000 });
    assert.deepEqual(computeWindow(120_000, 60_000), { start: 120_000, end: 180_000 });
    assert.deepEqual(computeWindow(179_999, 60_000), { start: 120_000, end: 180_000 });
  });

  test("client IP comes from the first x-forwarded-for hop and is length-capped", () => {
    const h = (v: Record<string, string>) => ({ get: (k: string) => v[k.toLowerCase()] ?? null });
    assert.equal(getClientIp(h({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" })), "203.0.113.9");
    assert.equal(getClientIp(h({ "x-real-ip": "198.51.100.4" })), "198.51.100.4");
    assert.equal(getClientIp(h({})), "unknown");
    assert.equal(getClientIp(h({ "x-forwarded-for": "9".repeat(300) })).length, 64);
  });
});

describe("model index definitions", () => {
  test("no model declares two indexes on the same key pattern (older MongoDB versions reject that)", () => {
    const models = { PasskeyCredential, PasskeyRegistrationAuthorization, PasskeyChallenge, PasskeyAuditLog, RateLimitBucket };
    for (const [name, model] of Object.entries(models)) {
      const keys = model.schema.indexes().map(([fields]) => JSON.stringify(fields));
      assert.equal(new Set(keys).size, keys.length, `${name} has duplicate key patterns: ${keys.join(" ")}`);
    }
  });

  test("the one-active-credential and one-open-authorization indexes are unique + partial", () => {
    const find = (model: typeof PasskeyCredential | typeof PasskeyRegistrationAuthorization) =>
      model.schema.indexes().find(([fields]) => JSON.stringify(fields) === JSON.stringify({ student: 1 }));
    for (const model of [PasskeyCredential, PasskeyRegistrationAuthorization]) {
      const index = find(model);
      assert.ok(index, `${model.modelName} must have a { student: 1 } index`);
      assert.equal(index?.[1]?.unique, true);
      assert.deepEqual(index?.[1]?.partialFilterExpression, { active: true });
    }
  });
});
