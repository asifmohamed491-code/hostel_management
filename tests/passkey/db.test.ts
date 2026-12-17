// tests/passkey/db.test.ts
//
// Database behaviour tests for the passkey layer: atomic single-use challenges, the
// "one active credential per student" index, the counter compare-and-set, the Mongo-backed rate
// limiter and the audit log. These need a REAL MongoDB (atomicity and unique indexes cannot be
// mocked), so - like scripts/test-*.ts - they refuse to run against anything but a test database:
//
//   TEST_MONGODB_URI=mongodb://127.0.0.1:27017/oasys_passkey_test npm run test:passkey
//
// Without TEST_MONGODB_URI the whole file is skipped (and says so). The database name must contain
// "test"; the database is dropped when the run finishes.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import { PasskeyChallenge } from "../../models/PasskeyChallenge";
import { PasskeyCredential } from "../../models/PasskeyCredential";
import { PasskeyRegistrationAuthorization } from "../../models/PasskeyRegistrationAuthorization";
import { PasskeyAuditLog } from "../../models/PasskeyAuditLog";
import { RateLimitBucket } from "../../models/RateLimitBucket";
import { consumeChallenge, createChallenge } from "../../lib/passkey/challenges";
import { applyVerifiedAssertion } from "../../lib/passkey/credential-store";
import { statusPatch } from "../../lib/passkey/credential-status";
import { recordAudit } from "../../lib/passkey/audit";
import { consumeRateLimit } from "../../lib/rate-limit";
import { dbSkipReason } from "./helpers/test-env";

// Each test file uses its own database (<name>_db) - see helpers/test-env.ts.
const SKIP_REASON = dbSkipReason("db");

const oid = () => new mongoose.Types.ObjectId();
const DUP_KEY = (error: unknown) => Boolean(error && typeof error === "object" && (error as { code?: number }).code === 11000);

let credCounter = 0;
function credentialDoc(student: mongoose.Types.ObjectId, overrides: Record<string, unknown> = {}) {
  credCounter++;
  return {
    student,
    credentialId: `cred-${Date.now()}-${credCounter}-${Math.random().toString(36).slice(2)}`,
    publicKey: "cHVibGljLWtleQ",
    counter: 0,
    deviceType: "singleDevice",
    status: "pending_approval",
    ...overrides,
  };
}

describe("passkey database behaviour", { skip: SKIP_REASON }, () => {
  before(async () => {
    await mongoose.connect(process.env.MONGODB_URI as string, { bufferCommands: false });
    await Promise.all(
      [PasskeyChallenge, PasskeyCredential, PasskeyRegistrationAuthorization, PasskeyAuditLog, RateLimitBucket].map((m) => m.init())
    );
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  describe("challenges", () => {
    test("a challenge is consumed exactly once", async () => {
      const student = oid();
      const session = oid();
      const doc = await createChallenge({ challenge: "abc", student, purpose: "authentication", attendanceSession: session });
      const input = { challengeId: doc.id, student: student.toString(), purpose: "authentication" as const, attendanceSession: session.toString() };

      const first = await consumeChallenge(input);
      assert.deepEqual(first, { ok: true, challenge: "abc", challengeDocId: doc.id });
      assert.deepEqual(await consumeChallenge(input), { ok: false, reason: "already_used" });
    });

    test("an expired challenge is rejected and left unconsumed", async () => {
      const student = oid();
      const session = oid();
      const old = new Date(Date.now() - 5 * 60_000);
      const doc = await createChallenge({ challenge: "old", student, purpose: "authentication", attendanceSession: session, now: old });
      const result = await consumeChallenge({ challengeId: doc.id, student: student.toString(), purpose: "authentication", attendanceSession: session.toString() });
      assert.deepEqual(result, { ok: false, reason: "expired" });
      assert.equal((await PasskeyChallenge.findById(doc.id).lean())?.consumedAt, undefined);
    });

    test("another student cannot consume (or burn) my challenge", async () => {
      const me = oid();
      const other = oid();
      const session = oid();
      const doc = await createChallenge({ challenge: "mine", student: me, purpose: "authentication", attendanceSession: session });
      const stolen = await consumeChallenge({ challengeId: doc.id, student: other.toString(), purpose: "authentication", attendanceSession: session.toString() });
      assert.deepEqual(stolen, { ok: false, reason: "wrong_student" });
      // still usable by its owner
      const own = await consumeChallenge({ challengeId: doc.id, student: me.toString(), purpose: "authentication", attendanceSession: session.toString() });
      assert.equal(own.ok, true);
    });

    test("purpose and attendance-session binding are enforced", async () => {
      const student = oid();
      const session = oid();
      const doc = await createChallenge({ challenge: "bound", student, purpose: "authentication", attendanceSession: session });
      assert.deepEqual(
        await consumeChallenge({ challengeId: doc.id, student: student.toString(), purpose: "authentication", attendanceSession: oid().toString() }),
        { ok: false, reason: "wrong_binding" }
      );
      assert.deepEqual(
        await consumeChallenge({ challengeId: doc.id, student: student.toString(), purpose: "registration", authorization: oid().toString() }),
        { ok: false, reason: "wrong_purpose" }
      );
      assert.equal(
        (await consumeChallenge({ challengeId: doc.id, student: student.toString(), purpose: "authentication", attendanceSession: session.toString() })).ok,
        true
      );
    });

    test("registration challenges are bound to the Warden authorization", async () => {
      const student = oid();
      const authorization = oid();
      const doc = await createChallenge({ challenge: "reg", student, purpose: "registration", authorization });
      assert.deepEqual(
        await consumeChallenge({ challengeId: doc.id, student: student.toString(), purpose: "registration", authorization: oid().toString() }),
        { ok: false, reason: "wrong_binding" }
      );
      assert.equal(
        (await consumeChallenge({ challengeId: doc.id, student: student.toString(), purpose: "registration", authorization: authorization.toString() })).ok,
        true
      );
    });

    test("a binding is mandatory when creating and consuming", async () => {
      await assert.rejects(createChallenge({ challenge: "x", student: oid(), purpose: "authentication" }), TypeError);
      await assert.rejects(createChallenge({ challenge: "x", student: oid(), purpose: "registration" }), TypeError);
      await assert.rejects(consumeChallenge({ challengeId: oid().toString(), student: oid().toString(), purpose: "authentication" }), TypeError);
    });

    test("unknown / malformed ids are 'not_found', never an exception", async () => {
      const common = { student: oid().toString(), purpose: "authentication" as const, attendanceSession: oid().toString() };
      assert.deepEqual(await consumeChallenge({ ...common, challengeId: oid().toString() }), { ok: false, reason: "not_found" });
      assert.deepEqual(await consumeChallenge({ ...common, challengeId: "not-an-id" }), { ok: false, reason: "not_found" });
      assert.deepEqual(await consumeChallenge({ ...common, challengeId: { $ne: null } as unknown as string }), { ok: false, reason: "not_found" });
    });

    test("30 concurrent submissions of one challenge: exactly one wins", async () => {
      const student = oid();
      const session = oid();
      const doc = await createChallenge({ challenge: "race", student, purpose: "authentication", attendanceSession: session });
      const input = { challengeId: doc.id, student: student.toString(), purpose: "authentication" as const, attendanceSession: session.toString() };
      const results = await Promise.all(Array.from({ length: 30 }, () => consumeChallenge(input)));
      assert.equal(results.filter((r) => r.ok).length, 1);
      assert.equal(results.filter((r) => !r.ok && r.reason === "already_used").length, 29);
    });

    test("TTL index removes challenges after the retention period", async () => {
      const indexes = await PasskeyChallenge.collection.indexes();
      const ttl = indexes.find((i) => i.key && (i.key as Record<string, number>).expiresAt === 1);
      assert.equal(ttl?.expireAfterSeconds, 600);
    });
  });

  describe("credentials: one active credential per student", () => {
    test("`active` is derived from status on create", async () => {
      const approved = await PasskeyCredential.create(credentialDoc(oid(), { status: "approved" }));
      const revoked = await PasskeyCredential.create(credentialDoc(oid(), { status: "revoked" }));
      assert.equal(approved.active, true);
      assert.equal(revoked.active, undefined);
    });

    test("a second pending/approved credential for the same student is refused by the database", async () => {
      const student = oid();
      await PasskeyCredential.create(credentialDoc(student, { status: "approved" }));
      await assert.rejects(PasskeyCredential.create(credentialDoc(student, { status: "pending_approval" })), DUP_KEY);
      await assert.rejects(PasskeyCredential.create(credentialDoc(student, { status: "approved" })), DUP_KEY);
      // other students are unaffected
      await PasskeyCredential.create(credentialDoc(oid(), { status: "approved" }));
    });

    test("replacement is only possible after the old credential is revoked", async () => {
      const student = oid();
      const first = await PasskeyCredential.create(credentialDoc(student, { status: "approved" }));
      await assert.rejects(PasskeyCredential.create(credentialDoc(student)), DUP_KEY);

      await PasskeyCredential.updateOne({ _id: first._id }, statusPatch("revoked"));
      const replacement = await PasskeyCredential.create(credentialDoc(student));
      assert.equal(replacement.status, "pending_approval");

      // the revoked one stays on record, inactive
      const old = await PasskeyCredential.findById(first._id).lean();
      assert.equal(old?.status, "revoked");
      assert.equal(old?.active, undefined);
    });

    test("rejected / revoked history never blocks a new credential", async () => {
      const student = oid();
      await PasskeyCredential.create(credentialDoc(student, { status: "rejected" }));
      await PasskeyCredential.create(credentialDoc(student, { status: "revoked" }));
      await PasskeyCredential.create(credentialDoc(student, { status: "revoked" }));
      await PasskeyCredential.create(credentialDoc(student, { status: "approved" }));
    });

    test("25 concurrent registrations for one student: exactly one is stored", async () => {
      const student = oid();
      const results = await Promise.allSettled(Array.from({ length: 25 }, () => PasskeyCredential.create(credentialDoc(student))));
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      assert.ok(results.filter((r) => r.status === "rejected").every((r) => DUP_KEY((r as PromiseRejectedResult).reason)));
    });

    test("a credential ID can only exist once", async () => {
      const first = await PasskeyCredential.create(credentialDoc(oid()));
      await assert.rejects(PasskeyCredential.create(credentialDoc(oid(), { credentialId: first.credentialId })), DUP_KEY);
    });

    test("the public key is not returned unless explicitly selected", async () => {
      const doc = await PasskeyCredential.create(credentialDoc(oid()));
      assert.equal((await PasskeyCredential.findById(doc._id).lean())?.publicKey, undefined);
      assert.equal((await PasskeyCredential.findById(doc._id).select("+publicKey").lean())?.publicKey, "cHVibGljLWtleQ");
    });
  });

  describe("registration authorizations", () => {
    const base = (student: mongoose.Types.ObjectId) => ({
      student,
      authorizedBy: oid(),
      purpose: "initial",
      idVerified: true,
      active: true,
      expiresAt: new Date(Date.now() + 60_000),
    });

    test("only one open authorization per student; a consumed one frees the slot", async () => {
      const student = oid();
      const first = await PasskeyRegistrationAuthorization.create(base(student));
      await assert.rejects(PasskeyRegistrationAuthorization.create(base(student)), DUP_KEY);
      await PasskeyRegistrationAuthorization.updateOne({ _id: first._id }, { $set: { consumedAt: new Date() }, $unset: { active: "" } });
      await PasskeyRegistrationAuthorization.create(base(student));
    });

    test("college-ID verification is mandatory", async () => {
      await assert.rejects(PasskeyRegistrationAuthorization.create({ ...base(oid()), idVerified: false }), /College ID verification/);
    });
  });

  describe("assertion bookkeeping (counter compare-and-set)", () => {
    test("a verified assertion advances the counter, refreshes BS and records flags", async () => {
      const doc = await PasskeyCredential.create(credentialDoc(oid(), { status: "approved", counter: 0 }));
      const ok = await applyVerifiedAssertion({ credentialDocId: doc.id, expectedCounter: 0, newCounter: 3, backedUp: true, flags: ["BACKUP_ELIGIBLE", "BACKED_UP"] });
      assert.equal(ok, true);
      const after = await PasskeyCredential.findById(doc._id).lean();
      assert.equal(after?.counter, 3);
      assert.equal(after?.backedUp, true);
      assert.ok(after?.lastUsedAt);
      assert.deepEqual(after?.flags.sort(), ["BACKED_UP", "BACKUP_ELIGIBLE"]);
    });

    test("a stale counter loses: the same assertion state cannot be applied twice", async () => {
      const doc = await PasskeyCredential.create(credentialDoc(oid(), { status: "approved", counter: 5 }));
      assert.equal(await applyVerifiedAssertion({ credentialDocId: doc.id, expectedCounter: 5, newCounter: 6, backedUp: false, flags: [] }), true);
      assert.equal(await applyVerifiedAssertion({ credentialDocId: doc.id, expectedCounter: 5, newCounter: 6, backedUp: false, flags: [] }), false);
      assert.equal((await PasskeyCredential.findById(doc._id).lean())?.counter, 6);
    });

    test("20 racing assertions that read the same counter: exactly one is applied", async () => {
      const doc = await PasskeyCredential.create(credentialDoc(oid(), { status: "approved", counter: 0 }));
      const results = await Promise.all(
        Array.from({ length: 20 }, (_, i) => applyVerifiedAssertion({ credentialDocId: doc.id, expectedCounter: 0, newCounter: i + 1, backedUp: false, flags: [] }))
      );
      assert.equal(results.filter(Boolean).length, 1);
    });

    test("a credential revoked before the write is not updated (revocation wins the race)", async () => {
      const doc = await PasskeyCredential.create(credentialDoc(oid(), { status: "approved" }));
      await PasskeyCredential.updateOne({ _id: doc._id }, statusPatch("revoked"));
      assert.equal(await applyVerifiedAssertion({ credentialDocId: doc.id, expectedCounter: 0, newCounter: 1, backedUp: false, flags: [] }), false);
      assert.equal((await PasskeyCredential.findById(doc._id).lean())?.counter, 0);
    });

    test("pending and rejected credentials can never record an assertion", async () => {
      for (const status of ["pending_approval", "rejected"]) {
        const doc = await PasskeyCredential.create(credentialDoc(oid(), { status }));
        assert.equal(await applyVerifiedAssertion({ credentialDocId: doc.id, expectedCounter: 0, newCounter: 1, backedUp: false, flags: [] }), false, status);
      }
    });

    test("counter-0 authenticators can keep authenticating (0 → 0)", async () => {
      const doc = await PasskeyCredential.create(credentialDoc(oid(), { status: "approved", counter: 0 }));
      assert.equal(await applyVerifiedAssertion({ credentialDocId: doc.id, expectedCounter: 0, newCounter: 0, backedUp: false, flags: [] }), true);
      assert.equal(await applyVerifiedAssertion({ credentialDocId: doc.id, expectedCounter: 0, newCounter: 0, backedUp: false, flags: [] }), true);
    });
  });

  describe("rate limiter", () => {
    test("allows up to the limit, then blocks with a retry hint", async () => {
      const key = `t:${oid()}`;
      const now = new Date(1_700_000_000_000);
      const seen = [];
      for (let i = 0; i < 4; i++) seen.push(await consumeRateLimit({ key, limit: 3, windowMs: 60_000, now }));
      assert.deepEqual(seen.map((r) => r.allowed), [true, true, true, false]);
      assert.deepEqual(seen.map((r) => r.remaining), [2, 1, 0, 0]);
      assert.ok((seen[3]?.retryAfterSec ?? 0) >= 1 && (seen[3]?.retryAfterSec ?? 99) <= 60);
    });

    test("the window rolls over and keys are independent", async () => {
      const key = `t:${oid()}`;
      const t0 = new Date(1_700_000_000_000);
      for (let i = 0; i < 3; i++) await consumeRateLimit({ key, limit: 2, windowMs: 60_000, now: t0 });
      assert.equal((await consumeRateLimit({ key, limit: 2, windowMs: 60_000, now: t0 })).allowed, false);
      assert.equal((await consumeRateLimit({ key, limit: 2, windowMs: 60_000, now: new Date(t0.getTime() + 60_000) })).allowed, true);
      assert.equal((await consumeRateLimit({ key: `t:${oid()}`, limit: 2, windowMs: 60_000, now: t0 })).allowed, true);
    });

    test("40 concurrent requests on a fresh key (limit 5): exactly 5 allowed, no upsert-race errors", async () => {
      const key = `t:${oid()}`;
      const now = new Date(1_700_000_000_000);
      const results = await Promise.all(Array.from({ length: 40 }, () => consumeRateLimit({ key, limit: 5, windowMs: 60_000, now })));
      assert.equal(results.filter((r) => r.allowed).length, 5);
    });

    test("invalid keys and configuration are rejected", async () => {
      await assert.rejects(consumeRateLimit({ key: "", limit: 1, windowMs: 60_000 }), TypeError);
      await assert.rejects(consumeRateLimit({ key: "k".repeat(300), limit: 1, windowMs: 60_000 }), TypeError);
      await assert.rejects(consumeRateLimit({ key: "k", limit: 0, windowMs: 60_000 }), TypeError);
      await assert.rejects(consumeRateLimit({ key: "k", limit: 1, windowMs: 10 }), TypeError);
    });

    test("finished windows are removed by a TTL index", async () => {
      const indexes = await RateLimitBucket.collection.indexes();
      const ttl = indexes.find((i) => i.key && (i.key as Record<string, number>).expiresAt === 1);
      assert.equal(ttl?.expireAfterSeconds, 0);
    });
  });

  describe("audit log", () => {
    test("writes an entry and never stores secrets", async () => {
      const student = oid();
      const wrote = await recordAudit({
        event: "attendance_rejected",
        student,
        actorRole: "student",
        reason: "COUNTER_REGRESSION",
        meta: { code: "X", challenge: "SECRET", signature: "SECRET", attempts: 2 },
        ip: "203.0.113.9",
      });
      assert.equal(wrote, true);
      const entry = await PasskeyAuditLog.findOne({ student }).lean();
      assert.equal(entry?.event, "attendance_rejected");
      assert.deepEqual(entry?.meta, { code: "X", attempts: 2 });
      assert.ok(!JSON.stringify(entry).includes("SECRET"));
    });

    test("best-effort by default (returns false), throws in strict mode", async () => {
      const silent = console.error;
      console.error = () => undefined;
      try {
        assert.equal(await recordAudit({ event: "nope" as never }), false);
        await assert.rejects(recordAudit({ event: "nope" as never }, { strict: true }), TypeError);
      } finally {
        console.error = silent;
      }
    });
  });
});
