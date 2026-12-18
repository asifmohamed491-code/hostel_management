// tests/passkey/validation.test.ts
//
// Pure tests (no database) for request validation and the device label helper.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { PasskeyServiceError } from "../../lib/passkey/errors";
import { describeDevice } from "../../lib/passkey/device-label";
import {
  authenticateOptionsBodySchema,
  authorizeBodySchema,
  historyQuerySchema,
  isObjectIdString,
  objectIdSchema,
  overviewQuerySchema,
  parseObjectId,
  parseWith,
  passkeyAssertionPayloadSchema,
  reasonBodySchema,
  registerVerifyBodySchema,
  replaceBodySchema,
} from "../../lib/passkey/validation";

const OID = "65a0000000000000000000aa";
/** zod omits keys whose value is undefined; compare shapes without them. */
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

describe("object ids", () => {
  test("only 24-hex strings are accepted (12-character strings that Mongoose would cast are not)", () => {
    assert.equal(isObjectIdString(OID), true);
    assert.equal(isObjectIdString(OID.toUpperCase()), true);
    for (const bad of ["abcdefghijkl", "123456789012", OID.slice(1), `${OID}0`, "", "{$ne:null}", "../x", 12, null, undefined, {}, [OID]]) {
      assert.equal(isObjectIdString(bad), false, String(bad));
      assert.equal(objectIdSchema.safeParse(bad).success, false, String(bad));
    }
  });

  test("parseObjectId turns bad input into a 400", () => {
    assert.throws(() => parseObjectId("nope"), (e: unknown) => e instanceof PasskeyServiceError && e.status === 400 && e.code === "INVALID_REQUEST");
  });
});

describe("request bodies", () => {
  test("authorize: idVerified must be literally true, purpose defaults to initial, unknown fields rejected", () => {
    assert.deepEqual(plain(parseWith(authorizeBodySchema, { idVerified: true })), { idVerified: true, purpose: "initial" });
    assert.equal(parseWith(authorizeBodySchema, { idVerified: true, purpose: "recovery", note: "  seen  " }).note, "seen");
    for (const bad of [{}, { idVerified: false }, { idVerified: "true" }, { idVerified: 1 }, { idVerified: true, purpose: "replacement" }, { idVerified: true, status: "approved" }, { idVerified: true, note: "x".repeat(301) }]) {
      assert.throws(() => parseWith(authorizeBodySchema, bad), PasskeyServiceError, JSON.stringify(bad).slice(0, 60));
    }
  });

  test("replace and reason bodies need a real reason", () => {
    assert.equal(parseWith(replaceBodySchema, { idVerified: true, reason: " New phone " }).reason, "New phone");
    for (const bad of [{ idVerified: true }, { idVerified: true, reason: "ab" }, { reason: "fine reason" }, { idVerified: true, reason: "x".repeat(301) }]) {
      assert.throws(() => parseWith(replaceBodySchema, bad));
    }
    assert.equal(parseWith(reasonBodySchema, { reason: "lost phone" }).reason, "lost phone");
    for (const bad of [{}, { reason: "  " }, { reason: "ab" }, { reason: "okay reason", approved: true }]) {
      assert.throws(() => parseWith(reasonBodySchema, bad));
    }
  });

  test("register/verify needs a challenge id and a response object, nothing else", () => {
    assert.ok(parseWith(registerVerifyBodySchema, { challengeId: OID, response: { id: "x" } }));
    for (const bad of [{}, { challengeId: "x", response: {} }, { challengeId: OID, response: "str" }, { challengeId: OID, response: [] }, { challengeId: OID, response: {}, studentId: OID }]) {
      assert.throws(() => parseWith(registerVerifyBodySchema, bad), PasskeyServiceError, JSON.stringify(bad).slice(0, 60));
    }
  });

  test("authenticate/options and attendance passkey payload validate strictly", () => {
    assert.equal(parseWith(authenticateOptionsBodySchema, { qrToken: " OASYS-TOKEN " }).qrToken, "OASYS-TOKEN");
    for (const bad of [{}, { qrToken: "  " }, { qrToken: "abc", extra: true }]) {
      assert.throws(() => parseWith(authenticateOptionsBodySchema, bad), PasskeyServiceError);
    }
    assert.ok(parseWith(passkeyAssertionPayloadSchema, { challengeId: OID, response: { id: "cred" } }));
    for (const bad of [{}, { challengeId: "bad", response: {} }, { challengeId: OID, response: {}, studentId: OID }]) {
      assert.throws(() => parseWith(passkeyAssertionPayloadSchema, bad), PasskeyServiceError);
    }
  });
});

describe("query strings", () => {
  test("overview: defaults, coercion, empty search treated as none, hard caps", () => {
    assert.deepEqual(plain(parseWith(overviewQuerySchema, {})), { filter: "all", page: 1, limit: 20 });
    assert.deepEqual(plain(parseWith(overviewQuerySchema, { q: "  ", page: "2", limit: "50", filter: "pending" })), { filter: "pending", page: 2, limit: 50 });
    assert.equal(parseWith(overviewQuerySchema, { filter: "revoked" }).filter, "revoked");
    assert.equal(parseWith(overviewQuerySchema, { filter: "rejected" }).filter, "rejected");
    for (const bad of [{ limit: "51" }, { limit: "0" }, { page: "0" }, { page: "x" }, { filter: "all-of-them" }, { q: "x".repeat(101) }]) {
      assert.throws(() => parseWith(overviewQuerySchema, bad), PasskeyServiceError, JSON.stringify(bad));
    }
  });

  test("history: category / student filters validated, limit capped at 100", () => {
    assert.deepEqual(parseWith(historyQuerySchema, { studentId: OID, category: "revocation", limit: "100" }), { studentId: OID, category: "revocation", page: 1, limit: 100 });
    for (const bad of [{ limit: "101" }, { category: "secrets" }, { studentId: "x" }]) {
      assert.throws(() => parseWith(historyQuerySchema, bad));
    }
  });
});

describe("device label", () => {
  test("is a short hint built from the User-Agent", () => {
    const cases: Array<[string, string]> = [
      ["Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0.0.0 Mobile Safari/537.36", "Android · Chrome"],
      ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1", "iPhone · Safari"],
      ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 CriOS/126.0.0.0 Mobile/15E148 Safari/604.1", "iPhone · Chrome"],
      ["Mozilla/5.0 (Linux; Android 13; SAMSUNG SM-S918B) AppleWebKit/537.36 SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36", "Android · Samsung Internet"],
      ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0", "Windows · Edge"],
      ["Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0", "Android · Firefox"],
    ];
    for (const [ua, expected] of cases) assert.equal(describeDevice(ua), expected, ua);
  });

  test("handles missing, unknown and hostile input", () => {
    assert.equal(describeDevice(undefined), "Unknown device");
    assert.equal(describeDevice(""), "Unknown device");
    assert.equal(describeDevice("curl/8.0"), "Unknown OS · browser");
    assert.ok(describeDevice("A".repeat(100_000) + " Android Chrome/1").length < 60);
    assert.equal(describeDevice("<script>alert(1)</script>").includes("<"), false);
  });
});
