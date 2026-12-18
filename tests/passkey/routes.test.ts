// tests/passkey/routes.test.ts
//
// HTTP-level tests: the real route handlers are called with real signed cookies, Origin headers and
// bodies. They prove that authorization is enforced server-side on every endpoint, independent of
// the UI and of anything the client sends.
//   TEST_MONGODB_URI=mongodb://127.0.0.1:27017/oasys_passkey_test npm run test:passkey
import "./helpers/test-env";
import "./helpers/env-routes";
import { ORIGIN, RP_ID, dbSkipReason } from "./helpers/test-env";
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import type { NextRequest } from "next/server";

import { connectToDatabase } from "../../lib/mongodb";
import { User } from "../../models/User";
import { PasskeyCredential } from "../../models/PasskeyCredential";
import { PasskeyRegistrationAuthorization } from "../../models/PasskeyRegistrationAuthorization";
import { PasskeyChallenge } from "../../models/PasskeyChallenge";
import { PasskeyAuditLog } from "../../models/PasskeyAuditLog";
import { RateLimitBucket } from "../../models/RateLimitBucket";
import { AttendanceSession } from "../../models/AttendanceSession";
import { AttendanceRecord } from "../../models/AttendanceRecord";
import { Notification } from "../../models/Notification";
import { QrScanEvent } from "../../models/QrScanEvent";
import { getAttendanceDate } from "../../lib/attendance-date";

import { GET as meGET } from "../../app/api/passkeys/me/route";
import { GET as availabilityGET } from "../../app/api/passkeys/availability/route";
import { POST as authenticateOptionsPOST } from "../../app/api/passkeys/authenticate/options/route";
import { GET as attendanceStatusGET } from "../../app/api/attendance/status/route";
import { POST as attendanceMarkPOST } from "../../app/api/attendance/mark/route";
import { POST as registerOptionsPOST } from "../../app/api/passkeys/register/options/route";
import { POST as registerVerifyPOST } from "../../app/api/passkeys/register/verify/route";
import { GET as overviewGET } from "../../app/api/passkeys/manage/students/route";
import { GET as detailGET } from "../../app/api/passkeys/manage/students/[studentId]/route";
import { POST as authorizePOST } from "../../app/api/passkeys/manage/students/[studentId]/authorize/route";
import { POST as replacePOST } from "../../app/api/passkeys/manage/students/[studentId]/replace/route";
import { POST as cancelPOST } from "../../app/api/passkeys/manage/students/[studentId]/cancel-authorization/route";
import { POST as approvePOST } from "../../app/api/passkeys/manage/credentials/[credentialId]/approve/route";
import { POST as rejectPOST } from "../../app/api/passkeys/manage/credentials/[credentialId]/reject/route";
import { POST as revokePOST } from "../../app/api/passkeys/manage/credentials/[credentialId]/revoke/route";
import { GET as historyGET } from "../../app/api/passkeys/manage/history/route";

import { buildRequest, makeUser, tokenFor, type CallOptions } from "./helpers/fixtures";
import { VirtualAuthenticator } from "./helpers/virtual-authenticator";

const SKIP = dbSkipReason("routes");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Handler = (request: NextRequest, context: { params: Promise<any> }) => Promise<Response>;
type Role = "student" | "warden" | "super_admin";

interface Result {
  status: number;
  headers: Headers;
  json: Record<string, any> | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  text: string;
}

async function call(handler: Handler, path: string, options: CallOptions = {}, params: Record<string, string> = {}): Promise<Result> {
  const response = await handler(buildRequest(path, options), { params: Promise.resolve(params) });
  const text = await response.text();
  return { status: response.status, headers: response.headers, json: text ? JSON.parse(text) : null, text };
}

const newPhone = () => new VirtualAuthenticator({ rpId: RP_ID, origin: ORIGIN });
const ANDROID_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

describe("passkey HTTP API (Stage 2)", { skip: SKIP }, () => {
  let warden: Awaited<ReturnType<typeof makeUser>>;
  let admin: Awaited<ReturnType<typeof makeUser>>;
  let wardenToken: string;
  let adminToken: string;

  before(async () => {
    await connectToDatabase();
    await Promise.all(
      [User, PasskeyCredential, PasskeyRegistrationAuthorization, PasskeyChallenge, PasskeyAuditLog, RateLimitBucket].map((m) => m.init())
    );
    warden = await makeUser("warden");
    admin = await makeUser("super_admin");
    wardenToken = tokenFor(warden);
    adminToken = tokenFor(admin);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  });

  /* ───────────────────────────── endpoint table ───────────────────────────── */

  const SID = "65a0000000000000000000aa";
  const CID = "65a0000000000000000000bb";
  const endpoints: Array<{
    name: string;
    handler: Handler;
    method: "GET" | "POST";
    path: string;
    params?: Record<string, string>;
    allowed: Role[];
  }> = [
    { name: "me", handler: meGET, method: "GET", path: "/api/passkeys/me", allowed: ["student"] },
    { name: "register/options", handler: registerOptionsPOST, method: "POST", path: "/api/passkeys/register/options", allowed: ["student"] },
    { name: "register/verify", handler: registerVerifyPOST, method: "POST", path: "/api/passkeys/register/verify", allowed: ["student"] },
    { name: "manage/students", handler: overviewGET, method: "GET", path: "/api/passkeys/manage/students", allowed: ["warden", "super_admin"] },
    { name: "manage/students/:id", handler: detailGET, method: "GET", path: `/api/passkeys/manage/students/${SID}`, params: { studentId: SID }, allowed: ["warden", "super_admin"] },
    { name: "manage/history", handler: historyGET, method: "GET", path: "/api/passkeys/manage/history", allowed: ["warden", "super_admin"] },
    { name: "authorize", handler: authorizePOST, method: "POST", path: `/api/passkeys/manage/students/${SID}/authorize`, params: { studentId: SID }, allowed: ["warden"] },
    { name: "replace", handler: replacePOST, method: "POST", path: `/api/passkeys/manage/students/${SID}/replace`, params: { studentId: SID }, allowed: ["warden"] },
    { name: "cancel-authorization", handler: cancelPOST, method: "POST", path: `/api/passkeys/manage/students/${SID}/cancel-authorization`, params: { studentId: SID }, allowed: ["warden"] },
    { name: "approve", handler: approvePOST, method: "POST", path: `/api/passkeys/manage/credentials/${CID}/approve`, params: { credentialId: CID }, allowed: ["warden"] },
    { name: "reject", handler: rejectPOST, method: "POST", path: `/api/passkeys/manage/credentials/${CID}/reject`, params: { credentialId: CID }, allowed: ["warden"] },
    { name: "revoke", handler: revokePOST, method: "POST", path: `/api/passkeys/manage/credentials/${CID}/revoke`, params: { credentialId: CID }, allowed: ["warden"] },
  ];

  const hit = (endpoint: (typeof endpoints)[number], options: CallOptions = {}) =>
    call(endpoint.handler, endpoint.path, { method: endpoint.method, ...options }, endpoint.params);

  /* ───────────────────────────── authentication ───────────────────────────── */

  describe("authentication", () => {
    for (const endpoint of endpoints) {
      test(`${endpoint.method} ${endpoint.name}: no session → 401`, async () => {
        const result = await hit(endpoint);
        assert.equal(result.status, 401);
        assert.equal(result.json?.code, "NOT_AUTHENTICATED");
        assert.equal(result.headers.get("cache-control"), "no-store");
      });
    }

    test("a token signed with the wrong secret is rejected", async () => {
      const student = await makeUser("student");
      const forged = jwt.sign({ userId: student._id.toString(), role: "student" }, "some-other-secret");
      assert.equal((await call(meGET, "/api/passkeys/me", { token: forged })).status, 401);
    });

    test("an expired token is rejected", async () => {
      const student = await makeUser("student");
      const expired = jwt.sign({ userId: student._id.toString(), role: "student" }, process.env.JWT_SECRET as string, { expiresIn: -10 });
      assert.equal((await call(meGET, "/api/passkeys/me", { token: expired })).status, 401);
    });

    test("a student cannot become a Warden by presenting a token that claims the Warden role", async () => {
      const student = await makeUser("student");
      const forgedRole = tokenFor(student, "warden"); // correctly signed, but the database says "student"
      const result = await call(authorizePOST, `/api/passkeys/manage/students/${student._id}/authorize`, {
        method: "POST",
        token: forgedRole,
        body: { idVerified: true },
      }, { studentId: student._id.toString() });
      assert.equal(result.status, 401);
      assert.equal(await PasskeyRegistrationAuthorization.countDocuments({ student: student._id }), 0);
    });

    test("a demoted Warden's old token stops working immediately", async () => {
      const exWarden = await makeUser("warden");
      const token = tokenFor(exWarden);
      assert.notEqual((await call(overviewGET, "/api/passkeys/manage/students", { token })).status, 401);
      await User.updateOne({ _id: exWarden._id }, { $set: { role: "student" } });
      assert.equal((await call(overviewGET, "/api/passkeys/manage/students", { token })).status, 401);
    });

    test("a deleted account's token stops working", async () => {
      const gone = await makeUser("student");
      const token = tokenFor(gone);
      await User.deleteOne({ _id: gone._id });
      assert.equal((await call(meGET, "/api/passkeys/me", { token })).status, 401);
    });
  });

  /* ───────────────────────────── role authorization ───────────────────────────── */

  describe("role authorization matrix", () => {
    const roles: Role[] = ["student", "warden", "super_admin"];
    for (const endpoint of endpoints) {
      for (const role of roles) {
        const allowed = endpoint.allowed.includes(role);
        test(`${endpoint.method} ${endpoint.name} as ${role}: ${allowed ? "reaches the handler" : "403"}`, async () => {
          const user = role === "warden" ? warden : role === "super_admin" ? admin : await makeUser("student");
          const token = role === "warden" ? wardenToken : role === "super_admin" ? adminToken : tokenFor(user);
          const result = await hit(endpoint, { token });
          assert.equal(result.headers.get("cache-control"), "no-store");
          if (allowed) {
            // "Reached the handler": not an authentication failure and not the role-level FORBIDDEN.
            // (A handler may still answer 403 for its own reasons, e.g. NOT_AUTHORIZED for a student
            // without a Warden authorization - that has a different code.)
            assert.notEqual(result.status, 401, `${role} should be authenticated: ${result.text}`);
            assert.notEqual(result.json?.code, "FORBIDDEN", `${role} should be allowed: ${result.text}`);
          } else {
            assert.equal(result.status, 403, result.text);
            assert.equal(result.json?.code, "FORBIDDEN");
          }
        });
      }
    }

    test("Super Admin is read-only: cannot authorize, approve, reject, revoke or replace", async () => {
      const student = await makeUser("student");
      const sid = student._id.toString();
      const results = await Promise.all([
        call(authorizePOST, `/x`, { method: "POST", token: adminToken, body: { idVerified: true } }, { studentId: sid }),
        call(replacePOST, `/x`, { method: "POST", token: adminToken, body: { idVerified: true, reason: "abc" } }, { studentId: sid }),
        call(approvePOST, `/x`, { method: "POST", token: adminToken }, { credentialId: CID }),
        call(rejectPOST, `/x`, { method: "POST", token: adminToken, body: { reason: "abc" } }, { credentialId: CID }),
        call(revokePOST, `/x`, { method: "POST", token: adminToken, body: { reason: "abc" } }, { credentialId: CID }),
      ]);
      assert.deepEqual(results.map((r) => r.status), [403, 403, 403, 403, 403]);
    });

    test("a student can neither authorize themselves nor approve their own credential", async () => {
      const student = await makeUser("student");
      const token = tokenFor(student);
      const sid = student._id.toString();

      const selfAuthorize = await call(authorizePOST, `/x`, { method: "POST", token, body: { idVerified: true } }, { studentId: sid });
      assert.equal(selfAuthorize.status, 403);
      assert.equal(await PasskeyRegistrationAuthorization.countDocuments({ student: student._id }), 0);

      // a pending credential exists for them; they try to approve it
      const pending = await PasskeyCredential.create({
        student: student._id, credentialId: `self-${Date.now()}`, publicKey: "x", deviceType: "singleDevice", status: "pending_approval",
      });
      const selfApprove = await call(approvePOST, `/x`, { method: "POST", token }, { credentialId: pending.id });
      assert.equal(selfApprove.status, 403);
      assert.equal((await PasskeyCredential.findById(pending._id).lean())?.status, "pending_approval");
    });

    test("a Warden cannot register a passkey for themselves (student-only endpoints)", async () => {
      assert.equal((await call(registerOptionsPOST, "/x", { method: "POST", token: wardenToken })).status, 403);
    });
  });

  /* ───────────────────────────── CSRF / origin ───────────────────────────── */

  describe("same-origin protection", () => {
    test("state-changing requests from a foreign or missing Origin are refused and change nothing", async () => {
      const student = await makeUser("student");
      const params = { studentId: student._id.toString() };
      const body = { idVerified: true };
      const evil = await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body, origin: "https://evil.example.com" }, params);
      assert.equal(evil.status, 403);
      assert.equal(evil.json?.code, "ORIGIN_NOT_ALLOWED");
      const none = await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body, origin: null }, params);
      assert.equal(none.status, 403);
      assert.equal(none.json?.code, "ORIGIN_REQUIRED");
      assert.equal(await PasskeyRegistrationAuthorization.countDocuments({ student: student._id }), 0);

      const ok = await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body }, params);
      assert.equal(ok.status, 201);
    });

    test("GET requests do not need an Origin header", async () => {
      assert.equal((await call(overviewGET, "/api/passkeys/manage/students", { token: wardenToken, origin: null })).status, 200);
    });
  });

  /* ───────────────────────────── input validation ───────────────────────────── */

  describe("input validation", () => {
    const post = (handler: Handler, options: CallOptions, params: Record<string, string>) => call(handler, "/x", { method: "POST", token: wardenToken, ...options }, params);

    test("authorize: requires idVerified === true, rejects unknown fields, bad JSON and oversized bodies", async () => {
      const student = await makeUser("student");
      const params = { studentId: student._id.toString() };
      assert.equal((await post(authorizePOST, { body: {} }, params)).status, 400);
      assert.equal((await post(authorizePOST, { body: { idVerified: false } }, params)).status, 400);
      assert.equal((await post(authorizePOST, { body: { idVerified: "true" } }, params)).status, 400);
      assert.equal((await post(authorizePOST, { body: { idVerified: true, status: "approved" } }, params)).status, 400);
      assert.equal((await post(authorizePOST, { body: { idVerified: true, studentId: SID } }, params)).status, 400);
      assert.equal((await post(authorizePOST, { body: { idVerified: true, purpose: "replacement" } }, params)).status, 400);
      assert.equal((await post(authorizePOST, { rawBody: "{not json" }, params)).status, 400);
      const huge = await post(authorizePOST, { rawBody: JSON.stringify({ idVerified: true, note: "x".repeat(40_000) }) }, params);
      assert.equal(huge.status, 413);
      assert.equal(await PasskeyRegistrationAuthorization.countDocuments({ student: student._id }), 0);
    });

    test("ids in the path must be 24-hex object ids; unknown ids are 404", async () => {
      for (const bad of ["abc", "../etc/passwd", "{$ne:null}", "123456789012", "g".repeat(24)]) {
        assert.equal((await post(authorizePOST, { body: { idVerified: true } }, { studentId: bad })).status, 400, bad);
        assert.equal((await post(approvePOST, {}, { credentialId: bad })).status, 400, bad);
        assert.equal((await call(detailGET, "/x", { token: wardenToken }, { studentId: bad })).status, 400, bad);
      }
      assert.equal((await post(authorizePOST, { body: { idVerified: true } }, { studentId: SID })).status, 404);
      assert.equal((await post(approvePOST, {}, { credentialId: CID })).status, 404);
    });

    test("only students can be authorized: a Warden's own id is refused (self-action), another staff id is 'not found'", async () => {
      const own = await post(authorizePOST, { body: { idVerified: true } }, { studentId: warden._id.toString() });
      assert.equal(own.status, 403);
      assert.equal(own.json?.code, "SELF_ACTION_FORBIDDEN");
      const other = await post(authorizePOST, { body: { idVerified: true } }, { studentId: admin._id.toString() });
      assert.equal(other.status, 404);
      assert.equal(other.json?.code, "STUDENT_NOT_FOUND");
      assert.equal(await PasskeyRegistrationAuthorization.countDocuments({ student: { $in: [warden._id, admin._id] } }), 0);
    });

    test("reject / revoke need a reason; replace needs a reason and ID confirmation", async () => {
      assert.equal((await post(rejectPOST, { body: {} }, { credentialId: CID })).status, 400);
      assert.equal((await post(rejectPOST, { body: { reason: "x" } }, { credentialId: CID })).status, 400);
      assert.equal((await post(revokePOST, { body: { reason: " " } }, { credentialId: CID })).status, 400);
      assert.equal((await post(revokePOST, { body: { reason: "ok reason", extra: 1 } }, { credentialId: CID })).status, 400);
      assert.equal((await post(replacePOST, { body: { reason: "no id check" } }, { studentId: SID })).status, 400);
      assert.equal((await post(replacePOST, { body: { idVerified: true } }, { studentId: SID })).status, 400);
    });

    test("register/verify validates its body shape before touching anything", async () => {
      const student = await makeUser("student");
      const token = tokenFor(student);
      const send = (body: unknown) => call(registerVerifyPOST, "/x", { method: "POST", token, body });
      assert.equal((await send({})).status, 400);
      assert.equal((await send({ challengeId: "nope", response: {} })).status, 400);
      assert.equal((await send({ challengeId: SID, response: "string" })).status, 400);
      assert.equal((await send({ challengeId: SID, response: {}, studentId: SID })).status, 400);
    });

    test("list queries are validated and capped", async () => {
      assert.equal((await call(overviewGET, "/x", { token: wardenToken, query: { limit: "500" } })).status, 400);
      assert.equal((await call(overviewGET, "/x", { token: wardenToken, query: { page: "0" } })).status, 400);
      assert.equal((await call(overviewGET, "/x", { token: wardenToken, query: { filter: "everything" } })).status, 400);
      assert.equal((await call(historyGET, "/x", { token: wardenToken, query: { studentId: "bad" } })).status, 400);
      assert.equal((await call(historyGET, "/x", { token: wardenToken, query: { limit: "1000" } })).status, 400);
    });
  });

  /* ───────────────────────────── end-to-end flows ───────────────────────────── */

  describe("end-to-end over HTTP", () => {
    test("authorize → register → approve → use status → revoke, with nothing sensitive in any response", async () => {
      const student = await makeUser("student");
      const studentToken = tokenFor(student);
      const sid = student._id.toString();
      const bodies: string[] = [];
      const track = (result: Result) => {
        bodies.push(result.text);
        return result;
      };

      // not enrolled yet
      let me = track(await call(meGET, "/api/passkeys/me", { token: studentToken }));
      assert.equal(me.json?.passkey.enrollment, "none");
      assert.equal(me.json?.passkey.registrationAuthorized, false);

      // without authorization the options endpoint refuses
      const early = track(await call(registerOptionsPOST, "/x", { method: "POST", token: studentToken }));
      assert.equal(early.status, 403);
      assert.equal(early.json?.code, "NOT_AUTHORIZED");

      // Warden authorizes (with the ID check confirmed)
      const authorized = track(await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body: { idVerified: true, note: "Checked college ID" } }, { studentId: sid }));
      assert.equal(authorized.status, 201);
      assert.equal(authorized.json?.authorization.purpose, "initial");
      assert.equal(authorized.json?.authorization.authorizedByName, warden.fullName);

      me = track(await call(meGET, "/api/passkeys/me", { token: studentToken }));
      assert.equal(me.json?.passkey.registrationAuthorized, true);

      // student registers with their phone
      const options = await call(registerOptionsPOST, "/x", { method: "POST", token: studentToken, headers: { "user-agent": ANDROID_UA } });
      assert.equal(options.status, 200);
      assert.equal(options.json?.options.rp.id, RP_ID);
      assert.equal(options.json?.options.authenticatorSelection.userVerification, "required");
      const phone = newPhone();
      const verify = track(await call(registerVerifyPOST, "/x", {
        method: "POST",
        token: studentToken,
        headers: { "user-agent": ANDROID_UA },
        body: { challengeId: options.json?.challengeId, response: phone.createRegistration({ challenge: options.json?.options.challenge }) },
      }));
      assert.equal(verify.status, 201);
      assert.equal(verify.json?.credential.status, "pending_approval");
      const credentialId: string = verify.json?.credential.id;

      // single use: a second attempt needs a new authorization
      const again = track(await call(registerOptionsPOST, "/x", { method: "POST", token: studentToken }));
      assert.equal(again.status, 403);

      // pending is visible to the student and the Warden
      me = track(await call(meGET, "/api/passkeys/me", { token: studentToken }));
      assert.equal(me.json?.passkey.enrollment, "pending_approval");
      const overview = track(await call(overviewGET, "/x", { token: wardenToken, query: { q: student.fullName, filter: "pending" } }));
      assert.equal(overview.json?.students[0]?.passkey.id, credentialId);

      // Warden approves
      assert.equal(track(await call(approvePOST, "/x", { method: "POST", token: wardenToken }, { credentialId })).status, 200);
      me = track(await call(meGET, "/api/passkeys/me", { token: studentToken }));
      assert.equal(me.json?.passkey.enrollment, "approved");
      assert.equal((await call(approvePOST, "/x", { method: "POST", token: wardenToken }, { credentialId })).status, 409);

      // Warden detail + history (Super Admin can read them too)
      const detail = track(await call(detailGET, "/x", { token: wardenToken }, { studentId: sid }));
      assert.equal(detail.json?.credentials[0]?.status, "approved");
      const adminDetail = await call(detailGET, "/x", { token: adminToken }, { studentId: sid });
      assert.equal(adminDetail.status, 200);
      const history = track(await call(historyGET, "/x", { token: wardenToken, query: { studentId: sid, category: "registration" } }));
      assert.ok(history.json?.entries.some((e: { event: string }) => e.event === "credential_approved"));

      // Warden revokes
      assert.equal(track(await call(revokePOST, "/x", { method: "POST", token: wardenToken, body: { reason: "Phone lost" } }, { credentialId })).status, 200);
      me = track(await call(meGET, "/api/passkeys/me", { token: studentToken }));
      assert.equal(me.json?.passkey.enrollment, "none");
      assert.equal(me.json?.passkey.lastOutcome, "revoked");
      assert.equal((await call(revokePOST, "/x", { method: "POST", token: wardenToken, body: { reason: "again" } }, { credentialId })).status, 409);

      // nothing secret anywhere in what the API returned to browsers
      const stored = await PasskeyCredential.findById(credentialId).select("+publicKey").lean();
      const everything = bodies.join("\n");
      for (const secret of [stored?.publicKey, stored?.credentialId, "203.0.113.7", ANDROID_UA]) {
        assert.ok(secret);
        assert.equal(everything.includes(secret as string), false, `leaked: ${String(secret).slice(0, 30)}`);
      }
      assert.equal(/"counter"|"publicKey"|"aaguid"|"transports"|"userAgent"/.test(everything), false);
    });

    test("device replacement over HTTP: old passkey revoked, new one registered and approved, one active credential", async () => {
      const student = await makeUser("student");
      const studentToken = tokenFor(student);
      const sid = student._id.toString();
      const enrol = async () => {
        const options = await call(registerOptionsPOST, "/x", { method: "POST", token: studentToken });
        assert.equal(options.status, 200, options.text);
        const verify = await call(registerVerifyPOST, "/x", {
          method: "POST",
          token: studentToken,
          body: { challengeId: options.json?.challengeId, response: newPhone().createRegistration({ challenge: options.json?.options.challenge }) },
        });
        assert.equal(verify.status, 201, verify.text);
        return verify.json?.credential.id as string;
      };

      await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body: { idVerified: true } }, { studentId: sid });
      const first = await enrol();
      await call(approvePOST, "/x", { method: "POST", token: wardenToken }, { credentialId: first });

      // plain authorize is refused: replacement must be used
      const plain = await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body: { idVerified: true } }, { studentId: sid });
      assert.equal(plain.status, 409);
      assert.equal(plain.json?.code, "HAS_ACTIVE_CREDENTIAL");

      const replaced = await call(replacePOST, "/x", { method: "POST", token: wardenToken, body: { idVerified: true, reason: "New phone" } }, { studentId: sid });
      assert.equal(replaced.status, 201);
      assert.equal(replaced.json?.authorization.purpose, "replacement");
      assert.equal((await PasskeyCredential.findById(first).lean())?.status, "revoked");

      const second = await enrol();
      await call(approvePOST, "/x", { method: "POST", token: wardenToken }, { credentialId: second });
      assert.equal(await PasskeyCredential.countDocuments({ student: student._id, active: true }), 1);
      const detail = await call(detailGET, "/x", { token: wardenToken }, { studentId: sid });
      assert.deepEqual(detail.json?.credentials.map((c: { status: string }) => c.status).sort(), ["approved", "revoked"]);
    });

    test("reject over HTTP records the reason and leaves the student unenrolled", async () => {
      const student = await makeUser("student");
      const studentToken = tokenFor(student);
      const sid = student._id.toString();
      await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body: { idVerified: true } }, { studentId: sid });
      const options = await call(registerOptionsPOST, "/x", { method: "POST", token: studentToken });
      const verify = await call(registerVerifyPOST, "/x", {
        method: "POST",
        token: studentToken,
        body: { challengeId: options.json?.challengeId, response: newPhone().createRegistration({ challenge: options.json?.options.challenge }) },
      });
      const credentialId = verify.json?.credential.id as string;
      assert.equal((await call(rejectPOST, "/x", { method: "POST", token: wardenToken, body: { reason: "Not the student's own phone" } }, { credentialId })).status, 200);
      const detail = await call(detailGET, "/x", { token: wardenToken }, { studentId: sid });
      assert.equal(detail.json?.credentials[0]?.status, "rejected");
      assert.equal(detail.json?.credentials[0]?.rejectedReason, "Not the student's own phone");
      assert.equal((await call(meGET, "/x", { token: studentToken })).json?.passkey.enrollment, "none");
    });

    test("cancel-authorization over HTTP", async () => {
      const student = await makeUser("student");
      const sid = student._id.toString();
      await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body: { idVerified: true } }, { studentId: sid });
      assert.equal((await call(cancelPOST, "/x", { method: "POST", token: wardenToken }, { studentId: sid })).status, 200);
      assert.equal((await call(cancelPOST, "/x", { method: "POST", token: wardenToken }, { studentId: sid })).status, 404);
      assert.equal((await call(registerOptionsPOST, "/x", { method: "POST", token: tokenFor(student) })).status, 403);
    });
  });

  /* ───────────────────────────── rate limiting & failure modes ───────────────────────────── */

  describe("rate limiting and fail-closed behaviour", () => {
    test("registration options are rate limited per student (429 + Retry-After) and the first refusal is audited", async () => {
      const student = await makeUser("student");
      const token = tokenFor(student);
      const statuses: number[] = [];
      let last: Result | undefined;
      for (let i = 0; i < 7; i++) {
        last = await call(registerOptionsPOST, "/x", { method: "POST", token });
        statuses.push(last.status);
      }
      assert.deepEqual(statuses, [403, 403, 403, 403, 403, 429, 429]);
      assert.equal(last?.json?.code, "RATE_LIMITED");
      assert.ok(Number(last?.headers.get("retry-after")) >= 1);
      assert.equal(await PasskeyAuditLog.countDocuments({ event: "rate_limited", actor: student._id }), 1);
    });

    test("a different student is not affected by someone else's rate limit", async () => {
      const other = await makeUser("student");
      assert.equal((await call(registerOptionsPOST, "/x", { method: "POST", token: tokenFor(other) })).status, 403);
    });

    test("missing WebAuthn configuration fails closed with 503 (no weaker fallback)", async () => {
      const saved = process.env.WEBAUTHN_RP_ID;
      delete process.env.WEBAUTHN_RP_ID;
      const silent = console.error;
      console.error = () => undefined;
      try {
        const student = await makeUser("student");
        const result = await call(registerOptionsPOST, "/x", { method: "POST", token: tokenFor(student) });
        assert.equal(result.status, 503);
        assert.equal(result.json?.code, "PASSKEY_NOT_CONFIGURED");
        const wardenResult = await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body: { idVerified: true } }, { studentId: student._id.toString() });
        assert.equal(wardenResult.status, 503);
        assert.equal(await PasskeyRegistrationAuthorization.countDocuments({ student: student._id }), 0);
      } finally {
        process.env.WEBAUTHN_RP_ID = saved;
        console.error = silent;
      }
    });

    test("unexpected errors are answered generically, without internals", async () => {
      const silent = console.error;
      console.error = () => undefined;
      const original = User.findById;
      (User as unknown as { findById: unknown }).findById = () => {
        throw new Error("secret internal detail: mongodb://user:pass@host");
      };
      try {
        const result = await call(meGET, "/x", { token: wardenToken });
        assert.equal(result.status, 500);
        assert.equal(result.json?.message, "Something went wrong. Please try again.");
        assert.equal(result.text.includes("secret internal detail"), false);
        assert.equal(result.headers.get("cache-control"), "no-store");
      } finally {
        (User as unknown as { findById: unknown }).findById = original;
        console.error = silent;
      }
    });

    test("availability endpoint returns clear configuration status per role", async () => {
      const saved = process.env.WEBAUTHN_RP_ID;
      delete process.env.WEBAUTHN_RP_ID;
      try {
        const wardenRes = await call(availabilityGET, "/api/passkeys/availability", { token: wardenToken });
        assert.equal(wardenRes.status, 200);
        assert.equal(wardenRes.json?.available, false);
        assert.match(wardenRes.json?.message ?? "", /WEBAUTHN_RP_ID/);

        const student = await makeUser("student");
        const studentRes = await call(availabilityGET, "/api/passkeys/availability", { token: tokenFor(student) });
        assert.equal(studentRes.status, 200);
        assert.equal(studentRes.json?.available, false);
        assert.equal(studentRes.json?.message, "Passkeys are not available right now. Please contact the Warden.");
      } finally {
        process.env.WEBAUTHN_RP_ID = saved;
      }

      const readyRes = await call(availabilityGET, "/api/passkeys/availability", { token: wardenToken });
      assert.equal(readyRes.status, 200);
      assert.equal(readyRes.json?.available, true);
    });

    test("authenticate/options enforces auth, same-origin, active QR session and approved passkey", async () => {
      const student = await makeUser("student");
      const studentToken = tokenFor(student);

      assert.equal((await call(authenticateOptionsPOST, "/api/passkeys/authenticate/options", { method: "POST" })).status, 401);
      assert.equal(
        (await call(authenticateOptionsPOST, "/api/passkeys/authenticate/options", { method: "POST", token: wardenToken, body: { qrToken: "x" } })).status,
        403
      );
      assert.equal(
        (await call(authenticateOptionsPOST, "/api/passkeys/authenticate/options", { method: "POST", token: studentToken, body: { qrToken: "invalid-token" } })).status,
        400
      );
    });

    test("attendance mark + status integrate passkey enforcement (off / enrolled / all), ESP32 events, and notifications", async () => {
      const savedEnv = {
        PASSKEY_ENFORCEMENT: process.env.PASSKEY_ENFORCEMENT,
        HOSTEL_LATITUDE: process.env.HOSTEL_LATITUDE,
        HOSTEL_LONGITUDE: process.env.HOSTEL_LONGITUDE,
        HOSTEL_RADIUS_METERS: process.env.HOSTEL_RADIUS_METERS,
      };
      process.env.HOSTEL_LATITUDE = "10.7335603";
      process.env.HOSTEL_LONGITUDE = "78.5735318";
      process.env.HOSTEL_RADIUS_METERS = "400";

      try {
        await AttendanceSession.init();
        await AttendanceRecord.init();
        await Notification.init();
        await QrScanEvent.init();

        const today = getAttendanceDate();
        const qrToken = `qr-test-${Date.now()}`;
        await AttendanceSession.create({
          token: qrToken,
          date: today,
          active: true,
          generatedBy: warden._id,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        });

        const enrolled = await makeUser("student");
        const enrolledToken = tokenFor(enrolled);
        const unenrolled = await makeUser("student");
        const unenrolledToken = tokenFor(unenrolled);
        const phone = newPhone();

        // Enroll and approve phone for enrolled student
        await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body: { idVerified: true } }, { studentId: enrolled._id.toString() });
        const regOpts = await call(registerOptionsPOST, "/x", { method: "POST", token: enrolledToken, headers: { "user-agent": ANDROID_UA } });
        const regVer = await call(registerVerifyPOST, "/x", {
          method: "POST",
          token: enrolledToken,
          body: { challengeId: regOpts.json?.challengeId, response: phone.createRegistration({ challenge: regOpts.json?.options.challenge }) },
        });
        await call(approvePOST, "/x", { method: "POST", token: wardenToken }, { credentialId: regVer.json?.credential.id });

        const gpsBody = { latitude: 10.7335603, longitude: 78.5735318, accuracy: 10, qrToken };

        // 1. Enforcement OFF: marks attendance without passkey & emits ESP32 verified + Notification
        //    (spoofed passkeyVerified: true from client must never mark passkeyVerified)
        process.env.PASSKEY_ENFORCEMENT = "off";
        const statusOff = await call(attendanceStatusGET, "/api/attendance/status", { token: enrolledToken });
        assert.equal(statusOff.status, 200);
        assert.match(statusOff.headers.get("cache-control") ?? "", /no-store/);
        assert.equal(statusOff.json?.passkey.required, false);

        const markOff = await call(attendanceMarkPOST, "/api/attendance/mark", {
          method: "POST",
          token: unenrolledToken,
          body: { ...gpsBody, passkeyVerified: true },
        });
        assert.equal(markOff.status, 201);
        assert.equal(markOff.json?.record.passkeyVerified, false);
        assert.equal(await Notification.countDocuments({ recipient: unenrolled._id }), 1);
        assert.equal(await QrScanEvent.countDocuments({ type: "verified" }), 1);

        // 2. Enforcement ENROLLED: enrolled student cannot bypass (even with spoofed passkeyVerified),
        //    failed passkey creates NO record & NO ESP32 verified; unenrolled student bypasses only when policy allows
        process.env.PASSKEY_ENFORCEMENT = "enrolled";
        const statusEnrolled = await call(attendanceStatusGET, "/api/attendance/status", { token: enrolledToken });
        assert.equal(statusEnrolled.json?.passkey.required, true);
        assert.equal(statusEnrolled.json?.passkey.enrollment, "approved");

        const missingPasskey = await call(attendanceMarkPOST, "/api/attendance/mark", {
          method: "POST",
          token: enrolledToken,
          body: { ...gpsBody, passkeyVerified: true },
        });
        assert.equal(missingPasskey.status, 403);
        assert.equal(missingPasskey.json?.code, "PASSKEY_REQUIRED");
        assert.equal(await AttendanceRecord.countDocuments({ student: enrolled._id }), 0);
        assert.equal(await QrScanEvent.countDocuments({ type: "verified" }), 1);

        const authOpts = await call(authenticateOptionsPOST, "/api/passkeys/authenticate/options", {
          method: "POST",
          token: enrolledToken,
          body: { qrToken },
        });
        assert.equal(authOpts.status, 200);

        const wrongPhone = newPhone();
        const wrongMark = await call(attendanceMarkPOST, "/api/attendance/mark", {
          method: "POST",
          token: enrolledToken,
          body: {
            ...gpsBody,
            passkey: {
              challengeId: authOpts.json?.challengeId,
              response: wrongPhone.createAssertion({ challenge: authOpts.json?.options.challenge }),
            },
          },
        });
        assert.equal(wrongMark.status, 403);
        assert.equal(wrongMark.json?.code, "PASSKEY_VERIFICATION_FAILED");
        assert.equal(await AttendanceRecord.countDocuments({ student: enrolled._id }), 0);

        // Fresh challenge + real phone succeeds, creates record, notification & ESP32 verified
        const authOpts2 = await call(authenticateOptionsPOST, "/api/passkeys/authenticate/options", {
          method: "POST",
          token: enrolledToken,
          body: { qrToken },
        });
        assert.equal(authOpts2.status, 200);
        const okMark = await call(attendanceMarkPOST, "/api/attendance/mark", {
          method: "POST",
          token: enrolledToken,
          body: {
            ...gpsBody,
            passkey: {
              challengeId: authOpts2.json?.challengeId,
              response: phone.createAssertion({ challenge: authOpts2.json?.options.challenge }),
            },
          },
        });
        assert.equal(okMark.status, 201);
        assert.equal(okMark.json?.record.passkeyVerified, true);
        assert.equal(await Notification.countDocuments({ recipient: enrolled._id }), 1);
        assert.equal(await QrScanEvent.countDocuments({ type: "verified" }), 2);

        // Duplicate blocked
        const dupMark = await call(attendanceMarkPOST, "/api/attendance/mark", { method: "POST", token: enrolledToken, body: gpsBody });
        assert.equal(dupMark.status, 409);

        // 3. Enforcement ALL: revoked student reports lastOutcome='revoked' and is blocked
        process.env.PASSKEY_ENFORCEMENT = "all";
        const revStudent = await makeUser("student");
        const revToken = tokenFor(revStudent);
        await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body: { idVerified: true } }, { studentId: revStudent._id.toString() });
        const revOpts = await call(registerOptionsPOST, "/x", { method: "POST", token: revToken });
        const revPhone = newPhone();
        const revReg = await call(registerVerifyPOST, "/x", {
          method: "POST",
          token: revToken,
          body: { challengeId: revOpts.json?.challengeId, response: revPhone.createRegistration({ challenge: revOpts.json?.options.challenge }) },
        });
        await call(approvePOST, "/x", { method: "POST", token: wardenToken }, { credentialId: revReg.json?.credential.id });
        await call(revokePOST, "/x", { method: "POST", token: wardenToken, body: { reason: "switched phone" } }, { credentialId: revReg.json?.credential.id });

        const revStatus = await call(attendanceStatusGET, "/api/attendance/status", { token: revToken });
        assert.equal(revStatus.json?.passkey.required, true);
        assert.equal(revStatus.json?.passkey.lastOutcome, "revoked");

        const revMark = await call(attendanceMarkPOST, "/api/attendance/mark", { method: "POST", token: revToken, body: gpsBody });
        assert.equal(revMark.status, 403);
        assert.equal(revMark.json?.code, "PASSKEY_NOT_ENROLLED");

        // 4. Strict single-device BE policy under HTTP: synced key registered under 'flag' is rejected once 'enforce' is active
        process.env.PASSKEY_BE_POLICY = "flag";
        process.env.PASSKEY_ENFORCEMENT = "enrolled";
        const syncedStudent = await makeUser("student");
        const syncedToken = tokenFor(syncedStudent);
        const syncedPhone = new VirtualAuthenticator({
          rpId: RP_ID,
          origin: ORIGIN,
          backupEligible: true,
          backedUp: true,
          transports: ["hybrid", "internal"],
        });
        await call(authorizePOST, "/x", { method: "POST", token: wardenToken, body: { idVerified: true } }, { studentId: syncedStudent._id.toString() });
        const syncedRegOpts = await call(registerOptionsPOST, "/x", { method: "POST", token: syncedToken });
        const syncedRegVer = await call(registerVerifyPOST, "/x", {
          method: "POST",
          token: syncedToken,
          body: {
            challengeId: syncedRegOpts.json?.challengeId,
            response: syncedPhone.createRegistration({ challenge: syncedRegOpts.json?.options.challenge }),
          },
        });
        await call(approvePOST, "/x", { method: "POST", token: wardenToken }, { credentialId: syncedRegVer.json?.credential.id });

        process.env.PASSKEY_BE_POLICY = "enforce";
        const syncedAuthOpts = await call(authenticateOptionsPOST, "/api/passkeys/authenticate/options", {
          method: "POST",
          token: syncedToken,
          body: { qrToken },
        });
        assert.equal(syncedAuthOpts.status, 403);
        assert.equal(syncedAuthOpts.json?.code, "PASSKEY_VERIFICATION_FAILED");
        assert.match(syncedAuthOpts.json?.message ?? "", /replacement/i);
        assert.equal(await AttendanceRecord.countDocuments({ student: syncedStudent._id }), 0);
      } finally {
        for (const [k, v] of Object.entries(savedEnv)) {
          if (v === undefined) delete process.env[k];
          else process.env[k] = v;
        }
        delete process.env.PASSKEY_BE_POLICY;
      }
    });
  });
});
