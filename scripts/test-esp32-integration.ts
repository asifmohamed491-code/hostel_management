/* eslint-disable @typescript-eslint/no-explicit-any */
// scripts/test-esp32-integration.ts
//
// Integration tests for the ESP32 terminal API (GET /api/device/attendance/state) and the QR
// scan events recorded by POST /api/attendance/mark.
//
// Needs a RUNNING app and a SAFE TEST DATABASE (name must contain "test"):
//   Terminal 1:  MONGODB_URI=mongodb://127.0.0.1:27017/oasys_test JWT_SECRET=<secret> \
//                ESP32_DEVICE_KEY=<24+ char key> npm run dev
//   Terminal 2:  MONGODB_URI=... JWT_SECRET=<same> ESP32_DEVICE_KEY=<same key> \
//                BASE_URL=http://localhost:3000 \
//                npx tsx --env-file=.env.local scripts/test-esp32-integration.ts
//   Optional:    ESP32_EXPECT_UNCONFIGURED=1  → only checks that a server started WITHOUT a
//                (valid) ESP32_DEVICE_KEY refuses every device request with 503 (fail closed).
// It creates users with the e-mail prefix "itest-" and removes everything it created.
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { getHostelGeofence } from "../lib/constants/geofence";
import { addDaysToAttendanceDate, getAttendanceDate } from "../lib/attendance-date";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const URI = process.env.MONGODB_URI;
const SECRET = process.env.JWT_SECRET;
const DEVICE_KEY = process.env.ESP32_DEVICE_KEY ?? "";
if (!URI || !SECRET) {
  console.error("MONGODB_URI and JWT_SECRET are required (same values the running app uses).");
  process.exit(2);
}
const dbName = new URL(URI).pathname.replace(/^\//, "");
if (!/test/i.test(dbName)) {
  console.error(`Refusing to run: database "${dbName}" does not look like a test database (name must contain "test").`);
  process.exit(2);
}

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  → " + detail : ""}`);
}

async function http(method: string, path: string, opts: { cookie?: string; bearer?: string; auth?: string; body?: unknown } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (opts.cookie) headers.cookie = `oasys_token=${opts.cookie}`;
  if (opts.bearer !== undefined) headers.authorization = `Bearer ${opts.bearer}`;
  if (opts.auth !== undefined) headers.authorization = opts.auth;
  const res = await fetch(BASE + path, { method, headers, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON */
  }
  return { status: res.status, json, text, headers: res.headers };
}
const STATE = "/api/device/attendance/state";
const device = (key = DEVICE_KEY) => http("GET", STATE, { bearer: key });

async function main() {
  if (process.env.ESP32_EXPECT_UNCONFIGURED === "1") {
    console.log("== Device endpoint must fail closed when ESP32_DEVICE_KEY is missing/too short ==");
    let r = await http("GET", STATE, { bearer: "x".repeat(40) });
    check("server without a valid device key: request with ANY bearer → 503", r.status === 503, String(r.status));
    r = await http("GET", STATE);
    check("server without a valid device key: request without credentials → 503", r.status === 503, String(r.status));
    check("503 body contains no session / token data", !/token|session|events/.test(r.text), r.text.slice(0, 60));
    console.log(`\n${passed} passed, ${failed} failed`);
    process.exit(failed ? 1 : 0);
  }
  if (DEVICE_KEY.length < 24) {
    console.error("ESP32_DEVICE_KEY (>= 24 chars, same value as the running app) is required.");
    process.exit(2);
  }

  await mongoose.connect(URI as string);
  const db = mongoose.connection.db!;
  const oid = (id: string) => new mongoose.Types.ObjectId(id);
  const sign = (id: string, role: string) => jwt.sign({ userId: id, role }, SECRET as string, { expiresIn: "1h" });
  const stamp = Date.now().toString(36);
  const startedAt = new Date();

  const mk = (n: string, role: string, i: number) => ({
    fullName: `ITest Person ${n}`, email: `itest-${stamp}-${n}@example.test`, password: "x", role, phone: "9",
    department: "CSE", year: "2", hostelBlock: "A", roomNumber: "101",
    registerNumber: `ITESTREG${stamp}${i}`, createdAt: new Date(), updatedAt: new Date(),
  });
  const names = ["warden", "admin", "s1", "s2", "s3", "s4", "s5", "s6"];
  const roles = ["warden", "super_admin", ...Array(6).fill("student")];
  const ins = await db.collection("users").insertMany(names.map((n, i) => mk(n, roles[i]!, i)));
  const ids = Object.values(ins.insertedIds).map(String);
  const [wardenId, adminId, ...sIds] = ids as [string, string, ...string[]];
  const wardenToken = sign(wardenId, "warden");
  const adminToken = sign(adminId, "super_admin");
  const S = sIds.map((id) => ({ id, token: sign(id, "student") }));
  const [A, B, C, D, E] = S as [(typeof S)[0], (typeof S)[0], (typeof S)[0], (typeof S)[0], (typeof S)[0]];

  const gf = getHostelGeofence();
  const at = (meters: number) => ({ latitude: gf.latitude + meters / 111194.93, longitude: gf.longitude, accuracy: 8 });
  const mark = (s: { token: string }, qrToken: string, loc = at(100)) =>
    http("POST", "/api/attendance/mark", { cookie: s.token, body: { qrToken, ...loc } });
  const sessions = db.collection("attendancesessions");
  const eventsCol = db.collection("qrscanevents");
  const today = getAttendanceDate();
  const yesterday = addDaysToAttendanceDate(today, -1);
  const countType = async (type: string) => {
    const r = await device();
    return (r.json?.events ?? []).filter((e: any) => e.type === type).length;
  };

  try {
    // ════════ 1. AUTHENTICATION ════════
    console.log("== 1. Device authentication ==");
    let r = await http("GET", STATE);
    check("no credentials → 401", r.status === 401, String(r.status));
    r = await device("wrong-key-wrong-key-wrong-key-wrong");
    check("wrong key → 401", r.status === 401, String(r.status));
    r = await device(DEVICE_KEY.slice(0, -1) + (DEVICE_KEY.endsWith("a") ? "b" : "a"));
    check("key differing in the last character → 401", r.status === 401, String(r.status));
    r = await device(DEVICE_KEY + "x");
    check("correct key + 1 extra character → 401", r.status === 401, String(r.status));
    r = await http("GET", STATE, { auth: `Basic ${Buffer.from("device:" + DEVICE_KEY).toString("base64")}` });
    check("non-Bearer scheme → 401", r.status === 401, String(r.status));
    r = await http("GET", STATE, { auth: "Bearer" });
    check("empty Bearer → 401", r.status === 401, String(r.status));
    for (const [role, tok] of [["warden", wardenToken], ["super admin", adminToken], ["student", A.token]] as const) {
      r = await http("GET", STATE, { cookie: tok });
      check(`${role} user cookie (no device key) → 401`, r.status === 401, String(r.status));
      r = await http("GET", STATE, { bearer: tok });
      check(`${role} user JWT presented as the device key → 401`, r.status === 401, String(r.status));
    }
    r = await device();
    check("correct device key → 200", r.status === 200, String(r.status));
    check("response is not cacheable", /no-store/.test(r.headers.get("cache-control") ?? ""));

    // ════════ 2. SESSION STATE + QR PAYLOAD ════════
    console.log("\n== 2. Session state and QR payload ==");
    await sessions.deleteMany({});
    r = await device();
    check("no session → state 'none', no token", r.json?.session?.state === "none" && !("token" in r.json.session), JSON.stringify(r.json?.session));

    const g1 = await http("POST", "/api/attendance/generate", { cookie: wardenToken });
    const T1: string = g1.json?.session?.token;
    check("setup: Warden generates a session with the EXISTING endpoint", g1.status === 201 && /^OASYS-[0-9A-F]{32}-\d{13}$/.test(T1), T1);
    r = await device();
    check("active session → state 'active'", r.json?.session?.state === "active");
    check("device receives EXACTLY the QR payload the Warden page shows (== generate token)", r.json?.session?.token === T1);
    const ws = await http("GET", "/api/attendance/status", { cookie: wardenToken });
    check("…and == the token the Warden page reads from /status", r.json?.session?.token === ws.json?.session?.token);
    check("expiresInSec ≈ 3 h", r.json?.session?.expiresInSec > 10790 && r.json?.session?.expiresInSec <= 10800, String(r.json?.session?.expiresInSec));
    check("token fits the firmware's QR capacity (<= 62 bytes at ECC level M, v4)", Buffer.byteLength(T1) <= 62, `${Buffer.byteLength(T1)} bytes`);
    const anon = await http("GET", STATE);
    check("unauthenticated response never contains the token", !anon.text.includes(T1));

    const g2 = await http("POST", "/api/attendance/generate", { cookie: wardenToken });
    const T2: string = g2.json.session.token;
    r = await device();
    check("Warden regenerates → device token changes to the new one, old one gone", r.json?.session?.token === T2 && !r.text.includes(T1));

    await sessions.updateMany({ token: T2 }, { $set: { expiresAt: new Date(Date.now() - 60_000) } });
    r = await device();
    check("expired session → state 'expired' and NO token", r.json?.session?.state === "expired" && !("token" in r.json.session) && !r.text.includes(T2), JSON.stringify(r.json?.session));
    await http("GET", "/api/attendance/status", { cookie: A.token }); // existing lazy deactivation (writes active:false)
    r = await device();
    check("…stays 'expired' after the status route lazily deactivates it (stable)", r.json?.session?.state === "expired");

    await sessions.deleteMany({});
    await sessions.insertOne({ token: `OASYS-ITEST-${stamp}-OLD`, date: yesterday, active: false, generatedBy: oid(wardenId), createdAt: new Date(Date.now() - 30 * 3600e3), generatedAt: new Date(Date.now() - 30 * 3600e3), expiresAt: new Date(Date.now() - 27 * 3600e3) });
    r = await device();
    check("previous day's expired session → 'none' (not a stale 'expired' screen)", r.json?.session?.state === "none");
    await sessions.deleteMany({});

    // ════════ 3. QR SCAN EVENTS ════════
    console.log("\n== 3. QR scan outcome events ==");
    const g3 = await http("POST", "/api/attendance/generate", { cookie: wardenToken });
    const T3: string = g3.json.session.token;
    await eventsCol.deleteMany({});
    r = await device();
    check("no scans yet → empty events", Array.isArray(r.json?.events) && r.json.events.length === 0);

    let m = await mark(A, T3);
    check("existing flow unchanged: valid QR + inside radius → 201", m.status === 201 && m.json?.code === "SUCCESS", String(m.status));
    r = await device();
    const ev = r.json?.events ?? [];
    check("successful attendance → exactly one 'verified' event", ev.length === 1 && ev[0].type === "verified", JSON.stringify(ev));
    check("event has only id/type/ageMs and a small age", ev[0] && Object.keys(ev[0]).sort().join(",") === "ageMs,id,type" && ev[0].ageMs < 5000, JSON.stringify(ev[0]));
    check("device response has NO personal data (name/register/room/student id)", !/ITest|ITESTREG|roomNumber|registerNumber|student/i.test(r.text.replace(/"state"|session/g, "")), r.text.slice(0, 100));

    m = await mark(A, T3);
    check("duplicate attendance → 409 and NO new event", m.status === 409 && (await countType("verified")) === 1, `${m.status}`);

    m = await mark(B, T3, at(900));
    check("valid QR but outside radius → 403 (unchanged) and NO event", m.status === 403 && m.json?.code === "OUT_OF_BOUNDS" && (await countType("verified")) === 1);
    m = await mark(B, "");
    check("empty QR → 400 and NO event", m.status === 400 && (await countType("invalid")) === 0);

    m = await mark(B, "OASYS-NOT-A-REAL-TOKEN");
    check("unknown QR → 400 INVALID_QR (unchanged)", m.status === 400 && m.json?.code === "INVALID_QR");
    check("…records one 'invalid' event", (await countType("invalid")) === 1);
    m = await mark(C, "OASYS-ANOTHER-FAKE-TOKEN");
    check("second bad QR within 3 s → still 400 but throttled (no second event)", m.status === 400 && (await countType("invalid")) === 1);

    const g4 = await http("POST", "/api/attendance/generate", { cookie: wardenToken });
    const T4: string = g4.json.session.token;
    await eventsCol.deleteMany({});
    m = await mark(D, T3);
    check("replaced (superseded) QR → 400 INVALID_QR (unchanged)", m.status === 400 && m.json?.code === "INVALID_QR");
    check("…records an 'invalid' event", (await countType("invalid")) === 1);

    await eventsCol.deleteMany({});
    await sessions.updateMany({ token: T4 }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    m = await mark(E, T4);
    check("expired QR → 410 SESSION_EXPIRED (unchanged)", m.status === 410 && m.json?.code === "SESSION_EXPIRED", String(m.status));
    check("…records an 'expired' event", (await countType("expired")) === 1);

    await eventsCol.insertOne({ type: "verified", createdAt: new Date(Date.now() - 60_000) });
    r = await device();
    check("events older than the 15 s window are not returned", !(r.json.events ?? []).some((e: any) => e.ageMs > 15_000) && (r.json.events ?? []).length === 1);

    // ════════ 4. WARDEN FLOW STILL BEHAVES AS BEFORE ════════
    console.log("\n== 4. Warden / student flows unchanged ==");
    const g5 = await http("POST", "/api/attendance/generate", { cookie: wardenToken });
    check("Warden generate still 201 with the same response shape", g5.status === 201 && ["id", "token", "date", "expiresAt", "active", "expired", "generatedBy"].every((k) => k in (g5.json?.session ?? {})));
    const ws2 = await http("GET", "/api/attendance/status", { cookie: wardenToken });
    check("Warden /status still returns the QR token", ws2.json?.session?.token === g5.json?.session?.token);
    const ss = await http("GET", "/api/attendance/status", { cookie: S[5]!.token });
    check("student /status still hides the QR token", !("token" in (ss.json?.session ?? {})) && !ss.text.includes(g5.json.session.token));
    check("record was created normally for the successful student (existing behaviour)", (await db.collection("attendancerecords").countDocuments({ student: oid(A.id) })) === 1);
  } finally {
    await db.collection("attendancerecords").deleteMany({ student: { $in: ids.map(oid) } });
    await sessions.deleteMany({ generatedBy: oid(wardenId) });
    await db.collection("notifications").deleteMany({ recipient: { $in: ids.map(oid) } });
    await db.collection("qrscanevents").deleteMany({ createdAt: { $gte: new Date(startedAt.getTime() - 120_000) } });
    await db.collection("users").deleteMany({ _id: { $in: ids.map(oid) } });
    await mongoose.disconnect();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error("Test run aborted:", e);
  process.exit(2);
});
