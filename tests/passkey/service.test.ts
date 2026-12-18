// tests/passkey/service.test.ts
//
// Stage 2 service-layer tests against a real MongoDB: supervised registration, Warden decisions,
// replacement, concurrency, audit and secrecy of the read models.
//   TEST_MONGODB_URI=mongodb://127.0.0.1:27017/oasys_passkey_test npm run test:passkey
import { ORIGIN, RP_ID, dbSkipReason } from "./helpers/test-env";
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import { User } from "../../models/User";
import { PasskeyCredential } from "../../models/PasskeyCredential";
import { PasskeyRegistrationAuthorization } from "../../models/PasskeyRegistrationAuthorization";
import { PasskeyChallenge } from "../../models/PasskeyChallenge";
import { PasskeyAuditLog } from "../../models/PasskeyAuditLog";
import { RateLimitBucket } from "../../models/RateLimitBucket";
import { PasskeyServiceError } from "../../lib/passkey/errors";
import { createChallenge, consumeChallenge } from "../../lib/passkey/challenges";
import { applyVerifiedAssertion } from "../../lib/passkey/credential-store";
import * as service from "../../lib/passkey/service";
import { makeUser } from "./helpers/fixtures";
import { VirtualAuthenticator } from "./helpers/virtual-authenticator";

const SKIP = dbSkipReason("service");
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";
const CTX = { ip: "203.0.113.50", userAgent: ANDROID_UA };

const newPhone = (extra: Partial<ConstructorParameters<typeof VirtualAuthenticator>[0]> = {}) =>
  new VirtualAuthenticator({ rpId: RP_ID, origin: ORIGIN, ...extra });

async function expectError(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof PasskeyServiceError, `expected PasskeyServiceError(${code}) but got ${String(error)}`);
    assert.equal(error.code, code);
    return true;
  });
}

type Doc = { _id: { toString(): string } };
const id = (doc: Doc) => doc._id.toString();

const authorize = (student: Doc, warden: Doc, extra: Record<string, unknown> = {}) =>
  service.authorizeRegistration({ studentId: id(student), actorId: id(warden), purpose: "initial", idVerified: true, ...extra });

/** Warden authorizes → student starts → student finishes with `phone`. Returns the stored credential view. */
async function register(student: Doc, warden: Doc, phone = newPhone()) {
  await authorize(student, warden);
  const started = await service.startRegistration({ studentId: id(student), ctx: CTX });
  const credential = await service.finishRegistration({
    studentId: id(student),
    challengeId: started.challengeId,
    response: phone.createRegistration({ challenge: started.options.challenge }),
    ctx: CTX,
  });
  return { credential, phone, started };
}

async function registerAndApprove(student: Doc, warden: Doc, phone = newPhone()) {
  const result = await register(student, warden, phone);
  await service.approveCredential({ credentialId: result.credential.id, actorId: id(warden) });
  return result;
}

describe("passkey service (Stage 2)", { skip: SKIP }, () => {
  let warden: Awaited<ReturnType<typeof makeUser>>;

  before(async () => {
    await mongoose.connect(process.env.MONGODB_URI as string, { bufferCommands: false });
    await Promise.all(
      [User, PasskeyCredential, PasskeyRegistrationAuthorization, PasskeyChallenge, PasskeyAuditLog, RateLimitBucket].map((m) => m.init())
    );
    warden = await makeUser("warden");
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  beforeEach(() => {
    delete process.env.PASSKEY_BE_POLICY;
  });

  /* ─────────────────────────────── authorization ─────────────────────────────── */

  describe("registration authorization", () => {
    test("is student-specific, short-lived (15 min), requires ID verification and is audited", async () => {
      const student = await makeUser("student");
      const view = await authorize(student, warden, { note: "ID card seen", ctx: CTX });

      assert.equal(view.purpose, "initial");
      assert.equal(view.authorizedByName, warden.fullName);
      const minutes = (new Date(view.expiresAt as string).getTime() - Date.now()) / 60_000;
      assert.ok(minutes > 14.5 && minutes <= 15.01, `expires in ${minutes} minutes`);

      const stored = await PasskeyRegistrationAuthorization.findOne({ student: student._id }).lean();
      assert.equal(stored?.idVerified, true);
      assert.equal(stored?.active, true);
      assert.equal(stored?.authorizedBy.toString(), id(warden));

      const audit = await PasskeyAuditLog.findOne({ event: "authorization_created", student: student._id }).lean();
      assert.equal(audit?.actor?.toString(), id(warden));
      assert.equal(audit?.actorRole, "warden");
      assert.equal(audit?.meta?.purpose, "initial");
    });

    test("only one open authorization per student", async () => {
      const student = await makeUser("student");
      await authorize(student, warden);
      await expectError(authorize(student, warden), "AUTHORIZATION_ALREADY_OPEN");
    });

    test("refuses without college-ID verification and creates nothing", async () => {
      const student = await makeUser("student");
      await expectError(authorize(student, warden, { idVerified: false }), "ID_NOT_VERIFIED");
      assert.equal(await PasskeyRegistrationAuthorization.countDocuments({ student: student._id }), 0);
    });

    test("only real students can be authorized (not wardens, unknown or malformed ids)", async () => {
      await expectError(authorize(warden, await makeUser("warden")), "STUDENT_NOT_FOUND");
      await expectError(authorize({ _id: new mongoose.Types.ObjectId() }, warden), "STUDENT_NOT_FOUND");
      await expectError(authorize({ _id: "not-an-id" }, warden), "STUDENT_NOT_FOUND");
      await expectError(authorize({ _id: { toString: () => "abcdefghijkl" } }, warden), "STUDENT_NOT_FOUND");
    });

    test("nobody can authorize themselves", async () => {
      const student = await makeUser("student");
      await expectError(authorize(student, student), "SELF_ACTION_FORBIDDEN");
      assert.equal(await PasskeyRegistrationAuthorization.countDocuments({ student: student._id }), 0);
    });

    test("is refused while the student already holds an active or pending passkey", async () => {
      const student = await makeUser("student");
      await register(student, warden); // pending
      await expectError(authorize(student, warden), "HAS_ACTIVE_CREDENTIAL");
    });

    test("an expired authorization cannot be used, and does not block a new one", async () => {
      const student = await makeUser("student");
      await authorize(student, warden);
      await PasskeyRegistrationAuthorization.updateOne({ student: student._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

      await expectError(service.startRegistration({ studentId: id(student) }), "NOT_AUTHORIZED");
      await authorize(student, warden); // expired one is cleared automatically
      await service.startRegistration({ studentId: id(student) });
      assert.equal(await PasskeyRegistrationAuthorization.countDocuments({ student: student._id, active: true }), 1);
    });

    test("an authorization that expires between start and finish is refused", async () => {
      const student = await makeUser("student");
      await authorize(student, warden);
      const started = await service.startRegistration({ studentId: id(student) });
      await PasskeyRegistrationAuthorization.updateOne({ student: student._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      await expectError(
        service.finishRegistration({
          studentId: id(student),
          challengeId: started.challengeId,
          response: newPhone().createRegistration({ challenge: started.options.challenge }),
        }),
        "NOT_AUTHORIZED"
      );
      assert.equal(await PasskeyCredential.countDocuments({ student: student._id }), 0);
    });

    test("can be cancelled by the Warden; afterwards registration is refused; cancellation is audited", async () => {
      const student = await makeUser("student");
      await authorize(student, warden);
      const started = await service.startRegistration({ studentId: id(student) });

      await service.cancelAuthorization({ studentId: id(student), actorId: id(warden), ctx: CTX });
      await expectError(service.startRegistration({ studentId: id(student) }), "NOT_AUTHORIZED");
      await expectError(
        service.finishRegistration({
          studentId: id(student),
          challengeId: started.challengeId,
          response: newPhone().createRegistration({ challenge: started.options.challenge }),
        }),
        "NOT_AUTHORIZED"
      );
      await expectError(service.cancelAuthorization({ studentId: id(student), actorId: id(warden) }), "AUTHORIZATION_NOT_FOUND");
      assert.ok(await PasskeyAuditLog.exists({ event: "authorization_cancelled", student: student._id, actor: warden._id }));
    });

    test("if the audit entry cannot be written the authorization is NOT granted", async () => {
      const student = await makeUser("student");
      const original = PasskeyAuditLog.create;
      const silent = console.error;
      console.error = () => undefined;
      (PasskeyAuditLog as unknown as { create: unknown }).create = async () => {
        throw new Error("audit store down");
      };
      try {
        await expectError(authorize(student, warden), "AUDIT_FAILED");
      } finally {
        (PasskeyAuditLog as unknown as { create: unknown }).create = original;
        console.error = silent;
      }
      assert.equal(await PasskeyRegistrationAuthorization.countDocuments({ student: student._id }), 0);
      await expectError(service.startRegistration({ studentId: id(student) }), "NOT_AUTHORIZED");
    });
  });

  /* ─────────────────────────────── registration ─────────────────────────────── */

  describe("student registration", () => {
    test("without a Warden authorization nothing can be started or finished", async () => {
      const student = await makeUser("student");
      await expectError(service.startRegistration({ studentId: id(student) }), "NOT_AUTHORIZED");
      // even a perfectly valid ceremony cannot be finished
      const challenge = await createChallenge({ challenge: "forged", student: student._id.toString(), purpose: "registration", authorization: new mongoose.Types.ObjectId() });
      await expectError(
        service.finishRegistration({ studentId: id(student), challengeId: challenge.id, response: newPhone().createRegistration({ challenge: "forged" }) }),
        "NOT_AUTHORIZED"
      );
      assert.equal(await PasskeyCredential.countDocuments({ student: student._id }), 0);
    });

    test("an authorization for one student never works for another", async () => {
      const alice = await makeUser("student");
      const bob = await makeUser("student");
      await authorize(alice, warden);
      await expectError(service.startRegistration({ studentId: id(bob) }), "NOT_AUTHORIZED");

      const started = await service.startRegistration({ studentId: id(alice) });
      // Bob tries to finish with Alice's challenge
      await expectError(
        service.finishRegistration({
          studentId: id(bob),
          challengeId: started.challengeId,
          response: newPhone().createRegistration({ challenge: started.options.challenge }),
        }),
        "NOT_AUTHORIZED"
      );
      // Alice's challenge was not burned by Bob's attempt
      const phone = newPhone();
      const done = await service.finishRegistration({
        studentId: id(alice),
        challengeId: started.challengeId,
        response: phone.createRegistration({ challenge: started.options.challenge }),
      });
      assert.equal(done.status, "pending_approval");
    });

    test("a successful registration is stored as PENDING, consumes the authorization and is audited", async () => {
      const student = await makeUser("student");
      const { credential } = await register(student, warden);

      assert.equal(credential.status, "pending_approval");
      assert.equal(credential.label, "Android · Chrome");

      const stored = await PasskeyCredential.findOne({ student: student._id }).select("+publicKey").lean();
      assert.equal(stored?.status, "pending_approval");
      assert.equal(stored?.active, true);
      assert.ok(stored?.publicKey);
      assert.equal(stored?.approvedAt, undefined);

      const auth = await PasskeyRegistrationAuthorization.findOne({ student: student._id }).lean();
      assert.ok(auth?.consumedAt);
      assert.equal(auth?.active, undefined);
      assert.equal(auth?.consumedCredential?.toString(), stored?._id.toString());

      const events = (await PasskeyAuditLog.find({ student: student._id }).lean()).map((e) => e.event);
      for (const expected of ["authorization_created", "registration_started", "registration_completed"]) {
        assert.ok(events.includes(expected as never), `missing audit event ${expected}`);
      }
    });

    test("the authorization is single-use: no second registration without a new authorization", async () => {
      const student = await makeUser("student");
      const { started } = await register(student, warden);
      await expectError(service.startRegistration({ studentId: id(student) }), "NOT_AUTHORIZED");
      // replaying the old challenge + a fresh response fails
      await expectError(
        service.finishRegistration({
          studentId: id(student),
          challengeId: started.challengeId,
          response: newPhone().createRegistration({ challenge: started.options.challenge }),
        }),
        "NOT_AUTHORIZED"
      );
      assert.equal(await PasskeyCredential.countDocuments({ student: student._id }), 1);
    });

    test("replaying the same challenge is refused", async () => {
      const student = await makeUser("student");
      await authorize(student, warden);
      const started = await service.startRegistration({ studentId: id(student) });
      const response = newPhone().createRegistration({ challenge: started.options.challenge });
      await service.finishRegistration({ studentId: id(student), challengeId: started.challengeId, response });
      await expectError(service.finishRegistration({ studentId: id(student), challengeId: started.challengeId, response }), "NOT_AUTHORIZED");
      assert.equal(await PasskeyCredential.countDocuments({ student: student._id }), 1);
    });

    test("an expired challenge is refused but the authorization stays open for a retry", async () => {
      const student = await makeUser("student");
      await authorize(student, warden);
      const started = await service.startRegistration({ studentId: id(student) });
      await PasskeyChallenge.updateOne({ _id: started.challengeId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

      await expectError(
        service.finishRegistration({
          studentId: id(student),
          challengeId: started.challengeId,
          response: newPhone().createRegistration({ challenge: started.options.challenge }),
        }),
        "REGISTRATION_FAILED"
      );
      assert.ok(await PasskeyRegistrationAuthorization.exists({ student: student._id, active: true }));

      const again = await service.startRegistration({ studentId: id(student) });
      const ok = await service.finishRegistration({
        studentId: id(student),
        challengeId: again.challengeId,
        response: newPhone().createRegistration({ challenge: again.options.challenge }),
      });
      assert.equal(ok.status, "pending_approval");
    });

    test("a newer start supersedes the older challenge", async () => {
      const student = await makeUser("student");
      await authorize(student, warden);
      const first = await service.startRegistration({ studentId: id(student) });
      const second = await service.startRegistration({ studentId: id(student) });
      await expectError(
        service.finishRegistration({
          studentId: id(student),
          challengeId: first.challengeId,
          response: newPhone().createRegistration({ challenge: first.options.challenge }),
        }),
        "REGISTRATION_FAILED"
      );
      const phone = newPhone();
      const ok = await service.finishRegistration({
        studentId: id(student),
        challengeId: second.challengeId,
        response: phone.createRegistration({ challenge: second.options.challenge }),
      });
      assert.equal(ok.status, "pending_approval");
    });

    test("a failed ceremony (wrong origin) is refused, audited, and keeps the authorization usable", async () => {
      const student = await makeUser("student");
      await authorize(student, warden);
      const started = await service.startRegistration({ studentId: id(student) });
      await expectError(
        service.finishRegistration({
          studentId: id(student),
          challengeId: started.challengeId,
          response: newPhone().createRegistration({ challenge: started.options.challenge, origin: "https://evil.example.com" }),
          ctx: CTX,
        }),
        "REGISTRATION_FAILED"
      );
      assert.ok(await PasskeyAuditLog.exists({ event: "registration_failed", student: student._id }));
      assert.ok(await PasskeyRegistrationAuthorization.exists({ student: student._id, active: true }));
      assert.equal(await PasskeyCredential.countDocuments({ student: student._id }), 0);
    });

    test("30 concurrent submissions of one registration create exactly one credential", async () => {
      const student = await makeUser("student");
      await authorize(student, warden);
      const started = await service.startRegistration({ studentId: id(student) });
      const response = newPhone().createRegistration({ challenge: started.options.challenge });
      const results = await Promise.allSettled(
        Array.from({ length: 30 }, () => service.finishRegistration({ studentId: id(student), challengeId: started.challengeId, response }))
      );
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal(await PasskeyCredential.countDocuments({ student: student._id }), 1);
    });

    test("the same physical credential cannot be registered for two accounts", async () => {
      const alice = await makeUser("student");
      const bob = await makeUser("student");
      const { phone } = await register(alice, warden);
      await authorize(bob, warden);
      const started = await service.startRegistration({ studentId: id(bob) });
      await expectError(
        service.finishRegistration({
          studentId: id(bob),
          challengeId: started.challengeId,
          response: phone.createRegistration({ challenge: started.options.challenge }),
        }),
        "REGISTRATION_FAILED"
      );
      assert.equal(await PasskeyCredential.countDocuments({ student: bob._id }), 0);
    });

    test("backup policy 'flag' (default) accepts a backup-eligible passkey and flags it for the Warden", async () => {
      const student = await makeUser("student");
      const { credential } = await register(student, warden, newPhone({ backupEligible: true, backedUp: true }));
      assert.equal(credential.backupEligible, true);
      assert.deepEqual([...credential.flags].sort(), ["BACKED_UP", "BACKUP_ELIGIBLE"]);
      assert.ok(await PasskeyAuditLog.exists({ event: "backup_flagged", student: student._id }));
    });

    test("backup policy 'enforce' rejects a backup-eligible passkey and keeps the authorization open", async () => {
      process.env.PASSKEY_BE_POLICY = "enforce";
      const student = await makeUser("student");
      await authorize(student, warden);
      const started = await service.startRegistration({ studentId: id(student) });
      await expectError(
        service.finishRegistration({
          studentId: id(student),
          challengeId: started.challengeId,
          response: newPhone({ backupEligible: true }).createRegistration({ challenge: started.options.challenge }),
        }),
        "REGISTRATION_POLICY"
      );
      assert.equal(await PasskeyCredential.countDocuments({ student: student._id }), 0);
      assert.ok(await PasskeyRegistrationAuthorization.exists({ student: student._id, active: true }));

      // a non-backup-eligible credential is still welcome
      const again = await service.startRegistration({ studentId: id(student) });
      const ok = await service.finishRegistration({
        studentId: id(student),
        challengeId: again.challengeId,
        response: newPhone().createRegistration({ challenge: again.options.challenge }),
      });
      assert.equal(ok.status, "pending_approval");
    });

    test("backup policy 'enforce' rejects a backed-up-only credential and blocks approving legacy synced pending credentials", async () => {
      process.env.PASSKEY_BE_POLICY = "flag";
      const legacyStudent = await makeUser("student");
      const { credential } = await register(legacyStudent, warden, newPhone({ backupEligible: true, backedUp: true }));

      process.env.PASSKEY_BE_POLICY = "enforce";
      await expectError(
        service.approveCredential({ credentialId: credential.id, actorId: id(warden) }),
        "REGISTRATION_POLICY"
      );
      assert.equal((await PasskeyCredential.findById(credential.id).lean())?.status, "pending_approval");

      const strictStudent = await makeUser("student");
      await authorize(strictStudent, warden);
      const started = await service.startRegistration({ studentId: id(strictStudent) });
      await expectError(
        service.finishRegistration({
          studentId: id(strictStudent),
          challengeId: started.challengeId,
          response: newPhone({ backupEligible: false, backedUp: true }).createRegistration({
            challenge: started.options.challenge,
          }),
        }),
        "REGISTRATION_POLICY"
      );
    });

    test("a student who already holds a credential cannot start another registration", async () => {
      const student = await makeUser("student");
      await register(student, warden);
      // a (hypothetical) leftover open authorization must still not allow a second credential
      await PasskeyRegistrationAuthorization.create({
        student: student._id,
        authorizedBy: warden._id,
        purpose: "initial",
        idVerified: true,
        active: true,
        expiresAt: new Date(Date.now() + 60_000),
      });
      await expectError(service.startRegistration({ studentId: id(student) }), "HAS_ACTIVE_CREDENTIAL");
    });

    test("registration options ask for a platform authenticator with required user verification", async () => {
      const student = await makeUser("student");
      await authorize(student, warden);
      const { options } = await service.startRegistration({ studentId: id(student) });
      assert.equal(options.rp.id, RP_ID);
      assert.equal(options.authenticatorSelection?.userVerification, "required");
      assert.equal(options.authenticatorSelection?.authenticatorAttachment, "platform");
      assert.equal(options.attestation, "none");
    });
  });

  /* ─────────────────────────────── approve / reject ─────────────────────────────── */

  describe("approval and rejection", () => {
    test("approving a pending credential makes it active+approved and is audited", async () => {
      const student = await makeUser("student");
      const { credential } = await register(student, warden);
      await service.approveCredential({ credentialId: credential.id, actorId: id(warden), ctx: CTX });

      const stored = await PasskeyCredential.findById(credential.id).lean();
      assert.equal(stored?.status, "approved");
      assert.equal(stored?.active, true);
      assert.equal(stored?.approvedBy?.toString(), id(warden));
      assert.ok(stored?.approvedAt);
      const audit = await PasskeyAuditLog.findOne({ event: "credential_approved", credential: credential.id }).lean();
      assert.equal(audit?.actor?.toString(), id(warden));
    });

    test("an approved credential can record assertions; a pending one cannot", async () => {
      const student = await makeUser("student");
      const { credential } = await register(student, warden);
      const attempt = () => applyVerifiedAssertion({ credentialDocId: credential.id, expectedCounter: 0, newCounter: 0, backedUp: false, flags: [] });
      assert.equal(await attempt(), false);
      await service.approveCredential({ credentialId: credential.id, actorId: id(warden) });
      assert.equal(await attempt(), true);
    });

    test("a credential can only be approved once, and only while pending", async () => {
      const student = await makeUser("student");
      const { credential } = await register(student, warden);
      await service.approveCredential({ credentialId: credential.id, actorId: id(warden) });
      await expectError(service.approveCredential({ credentialId: credential.id, actorId: id(warden) }), "INVALID_STATE");

      const other = await makeUser("student");
      const second = await register(other, warden);
      await service.revokeCredential({ credentialId: second.credential.id, actorId: id(warden), reason: "lost phone" });
      await expectError(service.approveCredential({ credentialId: second.credential.id, actorId: id(warden) }), "INVALID_STATE");
    });

    test("unknown or malformed credential ids are 'not found'", async () => {
      await expectError(service.approveCredential({ credentialId: new mongoose.Types.ObjectId().toString(), actorId: id(warden) }), "CREDENTIAL_NOT_FOUND");
      await expectError(service.approveCredential({ credentialId: "nope", actorId: id(warden) }), "CREDENTIAL_NOT_FOUND");
      await expectError(service.revokeCredential({ credentialId: "nope", actorId: id(warden), reason: "x y z" }), "CREDENTIAL_NOT_FOUND");
    });

    test("nobody can approve, reject or revoke their own credential", async () => {
      const student = await makeUser("student");
      const { credential } = await register(student, warden);
      await expectError(service.approveCredential({ credentialId: credential.id, actorId: id(student) }), "SELF_ACTION_FORBIDDEN");
      await expectError(service.rejectCredential({ credentialId: credential.id, actorId: id(student), reason: "self" }), "SELF_ACTION_FORBIDDEN");
      await expectError(service.revokeCredential({ credentialId: credential.id, actorId: id(student), reason: "self" }), "SELF_ACTION_FORBIDDEN");
      assert.equal((await PasskeyCredential.findById(credential.id).lean())?.status, "pending_approval");
    });

    test("if the audit entry cannot be written, the approval is rolled back to pending", async () => {
      const student = await makeUser("student");
      const { credential } = await register(student, warden);
      const original = PasskeyAuditLog.create;
      const silent = console.error;
      console.error = () => undefined;
      (PasskeyAuditLog as unknown as { create: unknown }).create = async () => {
        throw new Error("audit store down");
      };
      try {
        await expectError(service.approveCredential({ credentialId: credential.id, actorId: id(warden) }), "AUDIT_FAILED");
      } finally {
        (PasskeyAuditLog as unknown as { create: unknown }).create = original;
        console.error = silent;
      }
      const stored = await PasskeyCredential.findById(credential.id).lean();
      assert.equal(stored?.status, "pending_approval");
      assert.equal(stored?.approvedBy, undefined);
      assert.equal(stored?.active, true);
    });

    test("rejecting a pending credential records the reason, frees the student and requires a new authorization", async () => {
      const student = await makeUser("student");
      const { credential } = await register(student, warden);
      await service.rejectCredential({ credentialId: credential.id, actorId: id(warden), reason: "ID did not match", ctx: CTX });

      const stored = await PasskeyCredential.findById(credential.id).lean();
      assert.equal(stored?.status, "rejected");
      assert.equal(stored?.active, undefined);
      assert.equal(stored?.rejectedReason, "ID did not match");
      assert.equal(stored?.rejectedBy?.toString(), id(warden));
      const audit = await PasskeyAuditLog.findOne({ event: "credential_rejected", credential: credential.id }).lean();
      assert.equal(audit?.reason, "ID did not match");

      // cannot be approved afterwards; student cannot just register again
      await expectError(service.approveCredential({ credentialId: credential.id, actorId: id(warden) }), "INVALID_STATE");
      await expectError(service.startRegistration({ studentId: id(student) }), "NOT_AUTHORIZED");
      // ...but the Warden can authorize a fresh attempt
      const retry = await register(student, warden);
      assert.equal(retry.credential.status, "pending_approval");
    });

    test("an approved credential cannot be 'rejected' (it must be revoked)", async () => {
      const student = await makeUser("student");
      const { credential } = await registerAndApprove(student, warden);
      await expectError(service.rejectCredential({ credentialId: credential.id, actorId: id(warden), reason: "too late" }), "INVALID_STATE");
    });
  });

  /* ─────────────────────────────── revocation ─────────────────────────────── */

  describe("revocation", () => {
    const attempt = (credentialId: string, counter = 0) =>
      applyVerifiedAssertion({ credentialDocId: credentialId, expectedCounter: counter, newCounter: counter, backedUp: false, flags: [] });

    test("revoking an approved credential records who/when/why, audits it and blocks authentication", async () => {
      const student = await makeUser("student");
      const { credential } = await registerAndApprove(student, warden);
      assert.equal(await attempt(credential.id), true);

      await service.revokeCredential({ credentialId: credential.id, actorId: id(warden), reason: "Phone lost", ctx: CTX });
      const stored = await PasskeyCredential.findById(credential.id).lean();
      assert.equal(stored?.status, "revoked");
      assert.equal(stored?.active, undefined);
      assert.equal(stored?.revokedBy?.toString(), id(warden));
      assert.equal(stored?.revokedReason, "Phone lost");
      assert.ok(stored?.revokedAt);
      assert.equal((await PasskeyAuditLog.findOne({ event: "credential_revoked", credential: credential.id }).lean())?.reason, "Phone lost");

      assert.equal(await attempt(credential.id), false);
    });

    test("a pending credential can be revoked too; revoking twice is refused", async () => {
      const student = await makeUser("student");
      const { credential } = await register(student, warden);
      await service.revokeCredential({ credentialId: credential.id, actorId: id(warden), reason: "mistake" });
      await expectError(service.revokeCredential({ credentialId: credential.id, actorId: id(warden), reason: "again" }), "INVALID_STATE");
      await expectError(service.approveCredential({ credentialId: credential.id, actorId: id(warden) }), "INVALID_STATE");
    });

    test("revocation also kills attendance challenges that were already issued", async () => {
      const student = await makeUser("student");
      const { credential } = await registerAndApprove(student, warden);
      const session = new mongoose.Types.ObjectId();
      const challenge = await createChallenge({ challenge: "pending-auth", student: id(student), purpose: "authentication", attendanceSession: session });
      await service.revokeCredential({ credentialId: credential.id, actorId: id(warden), reason: "stolen" });
      const result = await consumeChallenge({ challengeId: challenge.id, student: id(student), purpose: "authentication", attendanceSession: session.toString() });
      assert.deepEqual(result, { ok: false, reason: "already_used" });
    });

    test("approve racing revoke: the credential always ends up revoked (never approved after revocation)", async () => {
      for (let round = 0; round < 15; round++) {
        const student = await makeUser("student");
        const { credential } = await register(student, warden);
        await Promise.allSettled([
          service.approveCredential({ credentialId: credential.id, actorId: id(warden) }),
          service.revokeCredential({ credentialId: credential.id, actorId: id(warden), reason: "race test" }),
        ]);
        const stored = await PasskeyCredential.findById(credential.id).lean();
        assert.equal(stored?.status, "revoked", `round ${round}`);
        assert.equal(stored?.active, undefined);
      }
    });

    test("revoke racing authentications: once revocation has completed, no authentication can ever succeed", async () => {
      for (let round = 0; round < 15; round++) {
        const student = await makeUser("student");
        const { credential } = await registerAndApprove(student, warden);
        const racers = Array.from({ length: 6 }, () => attempt(credential.id));
        await Promise.all([service.revokeCredential({ credentialId: credential.id, actorId: id(warden), reason: "race test" }), ...racers]);

        assert.equal((await PasskeyCredential.findById(credential.id).lean())?.status, "revoked");
        const after = await Promise.all(Array.from({ length: 20 }, () => attempt(credential.id)));
        assert.deepEqual(after.filter(Boolean), [], `round ${round}: an authentication succeeded after revocation`);
      }
    });
  });

  /* ─────────────────────────────── replacement ─────────────────────────────── */

  describe("device replacement", () => {
    test("revokes the old credential, opens a replacement authorization, and keeps exactly one active credential", async () => {
      const student = await makeUser("student");
      const oldPhone = await registerAndApprove(student, warden);

      const view = await service.authorizeReplacement({
        studentId: id(student),
        actorId: id(warden),
        reason: "Student changed phone",
        idVerified: true,
        ctx: CTX,
      });
      assert.equal(view.purpose, "replacement");

      // the old credential is revoked, with a reason mentioning the replacement, and can't authenticate
      const old = await PasskeyCredential.findById(oldPhone.credential.id).lean();
      assert.equal(old?.status, "revoked");
      assert.match(old?.revokedReason ?? "", /Replacement authorized: Student changed phone/);
      assert.equal(await applyVerifiedAssertion({ credentialDocId: oldPhone.credential.id, expectedCounter: 0, newCounter: 0, backedUp: false, flags: [] }), false);

      const events = (await PasskeyAuditLog.find({ student: student._id }).lean()).map((e) => e.event);
      assert.ok(events.includes("credential_revoked") && events.includes("replacement_authorized"));

      // the student registers the new phone; Warden approves it
      const newPhoneReg = await register2(student, newPhone());
      await service.approveCredential({ credentialId: newPhoneReg.id, actorId: id(warden) });

      const live = await PasskeyCredential.find({ student: student._id, active: true }).lean();
      assert.equal(live.length, 1);
      assert.equal(live[0]?._id.toString(), newPhoneReg.id);
      assert.equal(live[0]?.status, "approved");
      assert.equal(await PasskeyCredential.countDocuments({ student: student._id }), 2);
    });

    // After replacement the Warden authorization is already open, so register without re-authorizing.
    async function register2(student: Doc, phone: VirtualAuthenticator) {
      const started = await service.startRegistration({ studentId: id(student), ctx: CTX });
      return service.finishRegistration({
        studentId: id(student),
        challengeId: started.challengeId,
        response: phone.createRegistration({ challenge: started.options.challenge }),
        ctx: CTX,
      });
    }

    test("works for a pending credential too", async () => {
      const student = await makeUser("student");
      const { credential } = await register(student, warden);
      await service.authorizeReplacement({ studentId: id(student), actorId: id(warden), reason: "wrong phone enrolled", idVerified: true });
      assert.equal((await PasskeyCredential.findById(credential.id).lean())?.status, "revoked");
    });

    test("requires an active credential to replace", async () => {
      const student = await makeUser("student");
      await expectError(
        service.authorizeReplacement({ studentId: id(student), actorId: id(warden), reason: "nothing to replace", idVerified: true }),
        "NO_ACTIVE_CREDENTIAL"
      );
    });

    test("requires college-ID verification, a non-self actor and a student target", async () => {
      const student = await makeUser("student");
      await registerAndApprove(student, warden);
      await expectError(service.authorizeReplacement({ studentId: id(student), actorId: id(warden), reason: "abc", idVerified: false }), "ID_NOT_VERIFIED");
      await expectError(service.authorizeReplacement({ studentId: id(student), actorId: id(student), reason: "abc", idVerified: true }), "SELF_ACTION_FORBIDDEN");
      await expectError(service.authorizeReplacement({ studentId: id(warden), actorId: id(warden), reason: "abc", idVerified: true }), "SELF_ACTION_FORBIDDEN");
      assert.equal((await PasskeyCredential.findOne({ student: student._id }).lean())?.status, "approved"); // nothing changed
    });

    test("a refused replacement (authorization already open) leaves the old credential untouched", async () => {
      const student = await makeUser("student");
      const { credential } = await registerAndApprove(student, warden);
      await PasskeyRegistrationAuthorization.create({
        student: student._id,
        authorizedBy: warden._id,
        purpose: "recovery",
        idVerified: true,
        active: true,
        expiresAt: new Date(Date.now() + 60_000),
      });
      await expectError(
        service.authorizeReplacement({ studentId: id(student), actorId: id(warden), reason: "still has phone", idVerified: true }),
        "AUTHORIZATION_ALREADY_OPEN"
      );
      assert.equal((await PasskeyCredential.findById(credential.id).lean())?.status, "approved");
    });

    test("the database itself refuses a second active credential, whatever the application does", async () => {
      const student = await makeUser("student");
      await registerAndApprove(student, warden);
      await assert.rejects(
        PasskeyCredential.create({ student: student._id, credentialId: `forced-${Date.now()}`, publicKey: "x", deviceType: "singleDevice", status: "approved" }),
        (error: unknown) => (error as { code?: number }).code === 11000
      );
    });
  });

  /* ─────────────────────────────── read models ─────────────────────────────── */

  describe("read models", () => {
    test("student status moves none → authorized → pending → approved → revoked", async () => {
      const student = await makeUser("student");
      assert.deepEqual(await service.getMyPasskeyStatus(id(student)), {
        enrollment: "none",
        device: undefined,
        registrationAuthorized: false,
        authorizationExpiresAt: undefined,
        lastOutcome: undefined,
      });

      await authorize(student, warden);
      const authorized = await service.getMyPasskeyStatus(id(student));
      assert.equal(authorized.registrationAuthorized, true);
      assert.ok(authorized.authorizationExpiresAt);

      const started = await service.startRegistration({ studentId: id(student) });
      const done = await service.finishRegistration({
        studentId: id(student),
        challengeId: started.challengeId,
        response: newPhone().createRegistration({ challenge: started.options.challenge }),
        ctx: CTX,
      });
      const pending = await service.getMyPasskeyStatus(id(student));
      assert.equal(pending.enrollment, "pending_approval");
      assert.equal(pending.registrationAuthorized, false);

      await service.approveCredential({ credentialId: done.id, actorId: id(warden) });
      assert.equal((await service.getMyPasskeyStatus(id(student))).enrollment, "approved");

      await service.revokeCredential({ credentialId: done.id, actorId: id(warden), reason: "lost" });
      const revoked = await service.getMyPasskeyStatus(id(student));
      assert.equal(revoked.enrollment, "none");
      assert.equal(revoked.lastOutcome, "revoked");
    });

    test("no client-facing read model leaks keys, credential ids, counters, IPs, user agents or challenges", async () => {
      const student = await makeUser("student");
      const { credential } = await registerAndApprove(student, warden, newPhone());
      await service.rejectCredential({ credentialId: (await register(await makeUser("student"), warden)).credential.id, actorId: id(warden), reason: "x y z" });

      const raw = await PasskeyCredential.findById(credential.id).select("+publicKey").lean();
      const challenges = (await PasskeyChallenge.find({ student: student._id }).lean()).map((c) => c.challenge);
      const outputs = {
        me: await service.getMyPasskeyStatus(id(student)),
        overview: await service.listPasskeyOverview({ filter: "all", page: 1, limit: 50 }),
        detail: await service.getStudentPasskeyDetail(id(student)),
        history: await service.listPasskeyHistory({ category: "all", page: 1, limit: 100 }),
        registered: credential,
      };
      const json = JSON.stringify(outputs);

      const secrets: Array<[string, string | undefined]> = [
        ["public key", raw?.publicKey],
        ["WebAuthn credential id", raw?.credentialId],
        ["raw user agent", ANDROID_UA],
        ["client IP", "203.0.113.50"],
        ["authorization id", raw?.authorization?.toString()],
        ...challenges.map((c): [string, string] => ["challenge", c]),
      ];
      for (const [label, value] of secrets) {
        assert.ok(value, `fixture for ${label} missing`);
        assert.equal(json.includes(value as string), false, `${label} leaked into a client response`);
      }
      for (const key of ['"counter"', '"publicKey"', '"credentialId":"', '"aaguid"', '"transports"', '"userAgent"', '"ip"', '"meta"', '"challenge"']) {
        assert.equal(json.includes(key), false, `${key} present in client responses`);
      }
    });

    test("overview: search is regex-safe, filters work and pagination is stable", async () => {
      const tag = `ZQ${Date.now()}`;
      const students = [];
      for (let i = 0; i < 5; i++) students.push(await makeUser("student", { fullName: `${tag} Student ${i}` }));
      const approvedStudent = students[0] as Doc;
      const pendingStudent = students[1] as Doc;
      const authorizedStudent = students[2] as Doc;
      await registerAndApprove(approvedStudent, warden);
      await register(pendingStudent, warden);
      await authorize(authorizedStudent, warden);

      const names = async (filter: "all" | "approved" | "pending" | "not_enrolled" | "authorized") =>
        (await service.listPasskeyOverview({ q: tag, filter, page: 1, limit: 50 })).students.map((s) => s.id).sort();

      assert.deepEqual(await names("approved"), [id(approvedStudent)]);
      assert.deepEqual(await names("pending"), [id(pendingStudent)]);
      assert.deepEqual(await names("authorized"), [id(authorizedStudent)]);
      assert.equal((await names("not_enrolled")).length, 3); // authorized-only + 2 untouched
      assert.equal((await names("all")).length, 5);

      const page1 = await service.listPasskeyOverview({ q: tag, filter: "all", page: 1, limit: 2 });
      const page3 = await service.listPasskeyOverview({ q: tag, filter: "all", page: 3, limit: 2 });
      assert.equal(page1.total, 5);
      assert.equal(page1.students.length, 2);
      assert.equal(page3.students.length, 1);

      const row = page1.students.find((s) => s.id === id(approvedStudent));
      assert.equal(row?.passkey.status, "approved");

      // regex metacharacters are matched literally
      assert.equal((await service.listPasskeyOverview({ q: ".*", filter: "all", page: 1, limit: 50 })).total, 0);
      assert.equal((await service.listPasskeyOverview({ q: "(", filter: "all", page: 1, limit: 50 })).total, 0);
      // wardens / super admins never appear in the student overview
      const wardenName = warden.fullName;
      assert.equal((await service.listPasskeyOverview({ q: wardenName, filter: "all", page: 1, limit: 50 })).students.some((s) => s.id === id(warden)), false);
    });

    test("history can be filtered by student and category, and includes actor names", async () => {
      const student = await makeUser("student");
      const { credential } = await registerAndApprove(student, warden);
      await service.revokeCredential({ credentialId: credential.id, actorId: id(warden), reason: "history test" });

      const revocations = await service.listPasskeyHistory({ studentId: id(student), category: "revocation", page: 1, limit: 50 });
      assert.deepEqual(revocations.entries.map((e) => e.event), ["credential_revoked"]);
      assert.equal(revocations.entries[0]?.actorName, warden.fullName);
      assert.equal(revocations.entries[0]?.reason, "history test");

      const registrations = await service.listPasskeyHistory({ studentId: id(student), category: "registration", page: 1, limit: 50 });
      const types = registrations.entries.map((e) => e.event);
      for (const expected of ["authorization_created", "registration_started", "registration_completed", "credential_approved"]) {
        assert.ok(types.includes(expected), `missing ${expected}`);
      }
      assert.ok(!types.includes("credential_revoked"));

      const all = await service.listPasskeyHistory({ studentId: id(student), category: "all", page: 1, limit: 50 });
      assert.ok(all.entries.length >= types.length + 1);
      // newest first
      const times = all.entries.map((e) => new Date(e.at as string).getTime());
      assert.deepEqual([...times].sort((a, b) => b - a), times);
    });

    test("detail shows credential history, the open authorization and recent audit", async () => {
      const student = await makeUser("student");
      const { credential } = await registerAndApprove(student, warden);
      await service.authorizeReplacement({ studentId: id(student), actorId: id(warden), reason: "new phone", idVerified: true });

      const detail = await service.getStudentPasskeyDetail(id(student));
      assert.equal(detail.student.id, id(student));
      assert.equal(detail.credentials.length, 1);
      assert.equal(detail.credentials[0]?.id, credential.id);
      assert.equal(detail.credentials[0]?.status, "revoked");
      assert.equal(detail.credentials[0]?.revokedByName, warden.fullName);
      assert.equal(detail.openAuthorization?.purpose, "replacement");
      assert.ok(detail.recentHistory.length >= 3);

      await expectError(service.getStudentPasskeyDetail(id(warden)), "STUDENT_NOT_FOUND");
    });
  });

  /* ─────────────────────── availability & attendance verification ─────────────────────── */

  describe("availability and attendance passkey verification", () => {
    test("getPasskeyAvailability reports unavailable with role-specific message when unconfigured", () => {
      const saved = process.env.WEBAUTHN_RP_ID;
      delete process.env.WEBAUTHN_RP_ID;
      try {
        const wardenAvail = service.getPasskeyAvailability("warden");
        assert.equal(wardenAvail.available, false);
        assert.equal(wardenAvail.code, "PASSKEY_NOT_CONFIGURED");
        assert.match(wardenAvail.message ?? "", /WEBAUTHN_RP_ID/);

        const studentAvail = service.getPasskeyAvailability("student");
        assert.equal(studentAvail.available, false);
        assert.equal(studentAvail.message, "Passkeys are not available right now. Please contact the Warden.");
      } finally {
        process.env.WEBAUTHN_RP_ID = saved;
      }
      assert.equal(service.getPasskeyAvailability("warden").available, true);
    });

    test("verifyAttendanceAssertion enforces PASSKEY_ENFORCEMENT modes (off / enrolled / all) and single-use challenges", async () => {
      const sessionId = new mongoose.Types.ObjectId().toString();
      const enrolled = await makeUser("student");
      const unenrolled = await makeUser("student");
      const phone = newPhone();
      await registerAndApprove(enrolled, warden, phone);

      // off → never requires passkey
      delete process.env.PASSKEY_ENFORCEMENT;
      assert.deepEqual(
        await service.verifyAttendanceAssertion({ studentId: id(enrolled), attendanceSessionId: sessionId }),
        { required: false, verified: false }
      );

      // enrolled → unenrolled skips passkey, enrolled must authenticate
      process.env.PASSKEY_ENFORCEMENT = "enrolled";
      assert.deepEqual(
        await service.verifyAttendanceAssertion({ studentId: id(unenrolled), attendanceSessionId: sessionId }),
        { required: false, verified: false }
      );
      await expectError(
        service.verifyAttendanceAssertion({ studentId: id(enrolled), attendanceSessionId: sessionId }),
        "PASSKEY_REQUIRED"
      );

      const authOpts = await service.startAttendanceAuthentication({
        studentId: id(enrolled),
        attendanceSessionId: sessionId,
        ctx: CTX,
      });
      const assertion = phone.createAssertion({ challenge: authOpts.options.challenge });
      const ok = await service.verifyAttendanceAssertion({
        studentId: id(enrolled),
        attendanceSessionId: sessionId,
        passkey: { challengeId: authOpts.challengeId, response: assertion },
        ctx: CTX,
      });
      assert.equal(ok.required, true);
      assert.equal(ok.verified, true);

      // replay of the same challenge is refused
      await expectError(
        service.verifyAttendanceAssertion({
          studentId: id(enrolled),
          attendanceSessionId: sessionId,
          passkey: { challengeId: authOpts.challengeId, response: assertion },
        }),
        "PASSKEY_VERIFICATION_FAILED"
      );

      // all → unenrolled is rejected
      process.env.PASSKEY_ENFORCEMENT = "all";
      await expectError(
        service.verifyAttendanceAssertion({ studentId: id(unenrolled), attendanceSessionId: sessionId }),
        "PASSKEY_NOT_ENROLLED"
      );

      // pending_approval → startAttendanceAuthentication & verifyAttendanceAssertion report PASSKEY_PENDING_APPROVAL
      const pendingStudent = await makeUser("student");
      const pendingPhone = newPhone();
      await service.authorizeRegistration({
        studentId: id(pendingStudent),
        actorId: id(warden),
        purpose: "initial",
        idVerified: true,
      });
      const pendingOpts = await service.startRegistration({ studentId: id(pendingStudent), ctx: CTX });
      await service.finishRegistration({
        studentId: id(pendingStudent),
        challengeId: pendingOpts.challengeId,
        response: pendingPhone.createRegistration({ challenge: pendingOpts.options.challenge }),
        ctx: CTX,
      });
      await expectError(
        service.startAttendanceAuthentication({ studentId: id(pendingStudent), attendanceSessionId: sessionId, ctx: CTX }),
        "PASSKEY_PENDING_APPROVAL"
      );
      await expectError(
        service.verifyAttendanceAssertion({ studentId: id(pendingStudent), attendanceSessionId: sessionId, ctx: CTX }),
        "PASSKEY_PENDING_APPROVAL"
      );

      // revoked → rejected with revoked message & PASSKEY_NOT_ENROLLED under 'all', skipped under 'enrolled'
      const revokedStudent = await makeUser("student");
      const { credential: revCred } = await registerAndApprove(revokedStudent, warden);
      await service.revokeCredential({ credentialId: revCred.id, actorId: id(warden), reason: "lost phone", ctx: CTX });
      const revokedErr = await service
        .startAttendanceAuthentication({ studentId: id(revokedStudent), attendanceSessionId: sessionId, ctx: CTX })
        .catch((e) => e);
      assert.equal(revokedErr.code, "PASSKEY_NOT_ENROLLED");
      assert.match(revokedErr.message, /revoked/i);
      await expectError(
        service.verifyAttendanceAssertion({ studentId: id(revokedStudent), attendanceSessionId: sessionId, ctx: CTX }),
        "PASSKEY_NOT_ENROLLED"
      );
      process.env.PASSKEY_ENFORCEMENT = "enrolled";
      assert.deepEqual(
        await service.verifyAttendanceAssertion({ studentId: id(revokedStudent), attendanceSessionId: sessionId }),
        { required: false, verified: false }
      );
      delete process.env.PASSKEY_ENFORCEMENT;
    });

    test("strict single-device enforcement: rejects previously synced credentials, rejects flipped backup flags, and excludes hybrid transport", async () => {
      const sessionId = new mongoose.Types.ObjectId().toString();
      try {
        // 1. Register & approve a synced (multiDevice / BE=1, BS=1) credential while PASSKEY_BE_POLICY=flag
        process.env.PASSKEY_BE_POLICY = "flag";
        process.env.PASSKEY_ENFORCEMENT = "enrolled";
        const syncedStudent = await makeUser("student");
        const syncedPhone = newPhone({ backupEligible: true, backedUp: true, transports: ["hybrid", "internal"] });
        await registerAndApprove(syncedStudent, warden, syncedPhone);

        // Register & approve a single-device Android-style credential carrying ["hybrid", "internal"]
        const strictStudent = await makeUser("student");
        const strictPhone = newPhone({ backupEligible: false, backedUp: false, transports: ["hybrid", "internal"] });
        const { credential: strictCred } = await registerAndApprove(strictStudent, warden, strictPhone);

        // Enable strict single-device policy
        process.env.PASSKEY_BE_POLICY = "enforce";

        // Previously registered synced credential is rejected at BOTH startAttendanceAuthentication & verifyAttendanceAssertion
        // (existing approved credential is NOT auto-revoked; student gets clear replacement guidance)
        const startErr = await service
          .startAttendanceAuthentication({ studentId: id(syncedStudent), attendanceSessionId: sessionId, ctx: CTX })
          .catch((e) => e);
        assert.equal(startErr.code, "PASSKEY_VERIFICATION_FAILED");
        assert.match(startErr.message, /replacement/i);
        assert.equal((await PasskeyCredential.findOne({ student: syncedStudent._id, active: true }).lean())?.status, "approved");

        const verifyErr = await service
          .verifyAttendanceAssertion({
            studentId: id(syncedStudent),
            attendanceSessionId: sessionId,
            passkey: {
              challengeId: new mongoose.Types.ObjectId().toString(),
              response: syncedPhone.createAssertion({ challenge: "fake-challenge", backupEligible: false, backedUp: false }),
            },
            ctx: CTX,
          })
          .catch((e) => e);
        assert.equal(verifyErr.code, "PASSKEY_VERIFICATION_FAILED");

        // Single-device credential removes "hybrid" and allows only "internal"
        const strictOpts = await service.startAttendanceAuthentication({
          studentId: id(strictStudent),
          attendanceSessionId: sessionId,
          ctx: CTX,
        });
        assert.deepEqual(strictOpts.options.allowCredentials?.[0]?.transports, ["internal"]);

        // If the authenticator flips backedUp=true during authentication, reject and keep stored invariants intact
        await expectError(
          service.verifyAttendanceAssertion({
            studentId: id(strictStudent),
            attendanceSessionId: sessionId,
            passkey: {
              challengeId: strictOpts.challengeId,
              response: strictPhone.createAssertion({
                challenge: strictOpts.options.challenge,
                backupEligible: false,
                backedUp: true,
              }),
            },
            ctx: CTX,
          }),
          "PASSKEY_VERIFICATION_FAILED"
        );
        const storedAfterReject = await PasskeyCredential.findById(strictCred.id).lean();
        assert.equal(storedAfterReject?.backedUp, false);
        assert.equal(storedAfterReject?.deviceType, "singleDevice");

        // Atomic store guard refuses update if requireStrictSingleDevice is true for backed-up/multiDevice outcome
        assert.equal(
          await applyVerifiedAssertion({
            credentialDocId: strictCred.id,
            expectedCounter: storedAfterReject?.counter ?? 0,
            newCounter: (storedAfterReject?.counter ?? 0) + 1,
            deviceType: "multiDevice",
            backedUp: true,
            flags: ["BACKUP_ELIGIBLE", "BACKED_UP"],
            requireStrictSingleDevice: true,
          }),
          false
        );

        // Clean single-device assertion succeeds
        const strictOpts2 = await service.startAttendanceAuthentication({
          studentId: id(strictStudent),
          attendanceSessionId: sessionId,
          ctx: CTX,
        });
        const ok = await service.verifyAttendanceAssertion({
          studentId: id(strictStudent),
          attendanceSessionId: sessionId,
          passkey: {
            challengeId: strictOpts2.challengeId,
            response: strictPhone.createAssertion({ challenge: strictOpts2.options.challenge }),
          },
          ctx: CTX,
        });
        assert.equal(ok.verified, true);
      } finally {
        delete process.env.PASSKEY_ENFORCEMENT;
        delete process.env.PASSKEY_BE_POLICY;
      }
    });
  });
});
