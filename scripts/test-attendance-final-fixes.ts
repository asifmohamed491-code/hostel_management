/* eslint-disable @typescript-eslint/no-explicit-any */
// scripts/test-attendance-final-fixes.ts
//
// Integration tests for the two final attendance fixes:
//   1. Early "already marked" detection (GET /api/attendance/status) + backend duplicate guard.
//   2. Role-based authorization of GET /api/attendance/stats (personal data of other students).
//
// These hit a RUNNING app over HTTP and use the real database, so they need a SAFE TEST DATABASE:
//   Terminal 1:  MONGODB_URI=mongodb://127.0.0.1:27017/oasys_test JWT_SECRET=<secret> npm run dev
//   Terminal 2:  MONGODB_URI=mongodb://127.0.0.1:27017/oasys_test JWT_SECRET=<secret> \
//                BASE_URL=http://localhost:3000 \
//                npx tsx --env-file=.env.local scripts/test-attendance-final-fixes.ts
// (variables set in the shell win over --env-file, so .env.local only supplies HOSTEL_* values)
//
// Safety: refuses to run unless the database name contains "test". It creates users with the
// e-mail prefix "itest-" and removes everything it created (users, records, sessions,
// notifications) when it finishes. It runs against the REAL clock (no time travel).
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { getAttendanceDate, addDaysToAttendanceDate } from "../lib/attendance-date";
import { getHostelGeofence } from "../lib/constants/geofence";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const URI = process.env.MONGODB_URI;
const SECRET = process.env.JWT_SECRET;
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

async function api(method: string, path: string, token?: string, body?: unknown) {
  const res = await fetch(BASE + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { cookie: `oasys_token=${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON body */
  }
  return { status: res.status, json, text };
}

async function main() {
  await mongoose.connect(URI as string);
  const db = mongoose.connection.db!;
  const oid = (id: string) => new mongoose.Types.ObjectId(id);
  const sign = (id: string, role: string) => jwt.sign({ userId: id, role }, SECRET as string, { expiresIn: "1h" });
  const stamp = Date.now().toString(36);

  // ── seed throw-away users ──
  const mk = (n: string, role: string, i: number) => ({
    fullName: `ITest ${n}`, email: `itest-${stamp}-${n}@example.test`, password: "x", role, phone: "9",
    department: "CSE", year: "2", hostelBlock: "A", roomNumber: "101",
    registerNumber: `ITEST${stamp}${i}`, createdAt: new Date(), updatedAt: new Date(),
  });
  const names = ["warden", "admin", "s1", "s2", "s3", "s4", "s5", "s6"];
  const roles = ["warden", "super_admin", ...Array(6).fill("student")];
  const ins = await db.collection("users").insertMany(names.map((n, i) => mk(n, roles[i]!, i)));
  const ids = Object.values(ins.insertedIds).map(String);
  const [wardenId, adminId, ...studentIds] = ids as [string, string, ...string[]];
  const wardenToken = sign(wardenId, "warden");
  const adminToken = sign(adminId, "super_admin");
  const S = studentIds.map((id, i) => ({ id, token: sign(id, "student"), reg: `ITEST${stamp}${i + 2}`, name: `ITest s${i + 1}` }));
  const [A, B, C, D, E, F] = S as [(typeof S)[0], (typeof S)[0], (typeof S)[0], (typeof S)[0], (typeof S)[0], (typeof S)[0]];

  const gf = getHostelGeofence();
  const inside = { latitude: gf.latitude + 100 / 111194.93, longitude: gf.longitude, accuracy: 8 };
  const mark = (s: { token: string }, qrToken: string) => api("POST", "/api/attendance/mark", s.token, { qrToken, ...inside });
  const status = (s: { token: string }, qs = "") => api("GET", "/api/attendance/status" + qs, s.token);
  const records = (id: string) => db.collection("attendancerecords").countDocuments({ student: oid(id) });
  const sessions = db.collection("attendancesessions");
  const today = getAttendanceDate();
  const yesterday = addDaysToAttendanceDate(today, -1);

  try {
    // ════════════════ FIX 1: ALREADY MARKED ════════════════
    console.log("== Fix 1: early 'already marked' detection ==");
    const g1 = await api("POST", "/api/attendance/generate", wardenToken);
    check("setup: warden generates a session", g1.status === 201, String(g1.status));
    const T1: string = g1.json?.session?.token;

    check("setup: student A marks attendance", (await mark(A, T1)).status === 201);
    let r = await status(A);
    check("marked + active session → status returns the student's record for TODAY", r.json?.studentRecord?.date === today && r.json?.hasActiveSession === true);
    check("regression: student /status still has NO QR token field", !("token" in (r.json?.session ?? {})) && !r.text.includes(T1));
    const rw = await api("GET", "/api/attendance/status", wardenToken);
    check("regression: warden /status still includes the QR token (QR display preserved)", rw.json?.session?.token === T1);
    r = await status(B);
    check("unmarked student → no record, session active (can continue normally)", r.json?.studentRecord === null && r.json?.hasActiveSession === true);

    r = await status(B, `?studentId=${A.id}&student=${A.id}&userId=${A.id}`);
    check("client-supplied student id is ignored (B cannot see A's record)", r.json?.studentRecord === null);
    r = await status(A, `?studentId=${B.id}`);
    check("…and A still gets only A's own record", r.json?.studentRecord?.registerNumber === A.reg);

    await sessions.deleteMany({ generatedBy: oid(wardenId) });
    r = await status(A);
    check("marked + NO session at all → still 'already marked'", r.json?.session === null && !!r.json?.studentRecord);
    r = await status(B);
    check("unmarked + NO session → no record", r.json?.session === null && r.json?.studentRecord === null);

    await sessions.updateMany({}, { $set: { active: false } });
    await sessions.insertOne({ token: `OASYS-ITEST-${stamp}-EXP`, date: today, active: true, generatedBy: oid(wardenId), createdAt: new Date(Date.now() - 4 * 3600e3), generatedAt: new Date(Date.now() - 4 * 3600e3), expiresAt: new Date(Date.now() - 3600e3) });
    r = await status(A);
    check("marked + EXPIRED session → still 'already marked'", r.json?.session?.expired === true && !!r.json?.studentRecord);
    await sessions.deleteMany({ generatedBy: oid(wardenId) });

    const g2 = await api("POST", "/api/attendance/generate", wardenToken);
    const T2: string = g2.json?.session?.token;
    r = await status(A);
    check("NEW session on the same IST date → A still 'already marked'", !!r.json?.studentRecord && r.json?.hasActiveSession === true);
    r = await mark(A, T2);
    check("backend still rejects A with the new session's QR (409 ALREADY_MARKED)", r.status === 409 && r.json?.code === "ALREADY_MARKED", `${r.status} ${r.json?.code}`);
    check("A still has exactly one record", (await records(A.id)) === 1);
    r = await mark(B, T2);
    check("unmarked student B can still mark normally (201)", r.status === 201);

    const burst = await Promise.all(Array.from({ length: 8 }, () => mark(C, T2)));
    check("8 parallel submissions → exactly one 201", burst.filter((x) => x.status === 201).length === 1, burst.map((x) => x.status).join(","));
    check("…and exactly one record in the database", (await records(C.id)) === 1);

    // A previous day's session that was never lazily deactivated
    await sessions.updateMany({}, { $set: { active: false } });
    await sessions.insertOne({ token: `OASYS-ITEST-${stamp}-OLD`, date: yesterday, active: true, generatedBy: oid(wardenId), createdAt: new Date(Date.now() - 20 * 3600e3), generatedAt: new Date(Date.now() - 20 * 3600e3), expiresAt: new Date(Date.now() - 17 * 3600e3) });
    const rec = (student: string, date: string) => ({ student: oid(student), studentName: "x", registerNumber: "x", roomNumber: "101", date, status: "present", markedAt: new Date(), markingMethod: "QR_GPS", location: { distanceMeters: 10 } });
    await db.collection("attendancerecords").insertMany([rec(D.id, yesterday), rec(E.id, today)]);
    r = await status(D);
    check("stale yesterday-session: student who marked only YESTERDAY is NOT 'already marked' today", r.json?.studentRecord === null && r.json?.session?.expired === true, JSON.stringify(r.json?.studentRecord));
    // the previous call lazily deactivated the stale session; re-create the leftover state so this check is independent
    await sessions.updateMany({ token: `OASYS-ITEST-${stamp}-OLD` }, { $set: { active: true } });
    r = await status(E);
    check("stale yesterday-session: student who marked TODAY IS 'already marked'", r.json?.studentRecord?.date === today, JSON.stringify(r.json?.studentRecord));
    await sessions.deleteMany({ generatedBy: oid(wardenId) });

    // ════════════════ FIX 2: STATS AUTHORIZATION ════════════════
    console.log("\n== Fix 2: /api/attendance/stats authorization ==");
    r = await api("GET", "/api/attendance/stats");
    check("unauthenticated → 401", r.status === 401, String(r.status));
    r = await api("GET", "/api/attendance/stats", "not-a-valid-token");
    check("invalid token → 401", r.status === 401, String(r.status));
    r = await api("GET", "/api/attendance/stats", F.token);
    check("student → 403", r.status === 403, String(r.status));
    check("student response contains no personal data (no names / register numbers / rooms)", !/ITest|ITEST|recentCheckins|recentAttendanceTable|registerNumber/.test(r.text), r.text.slice(0, 80));
    r = await api("GET", "/api/attendance/stats", A.token);
    check("student who HAS marked attendance → still 403 (not even their own row via this endpoint)", r.status === 403 && !r.text.includes(A.reg));
    r = await api("GET", "/api/attendance/stats", sign(F.id, "visitor"));
    check("validly-signed token with an unknown role → 403 (allow-list, not deny-list)", r.status === 403, String(r.status));
    r = await api("GET", "/api/attendance/stats", wardenToken);
    check("warden → 200", r.status === 200, String(r.status));
    check("warden still receives the full dashboard payload", ["totalStudents", "todayAttendance", "weeklyAttendance", "recentCheckins", "recentAttendanceTable"].every((k) => k in (r.json ?? {})));
    check("warden still sees student details (register number of a checked-in student)", r.text.includes(A.reg) || r.text.includes(B.reg), "recent table/check-ins");
    r = await api("GET", "/api/attendance/stats", adminToken);
    check("super admin → 200 with the same payload", r.status === 200 && Array.isArray(r.json?.recentAttendanceTable), String(r.status));
  } finally {
    await db.collection("attendancerecords").deleteMany({ student: { $in: ids.map(oid) } });
    await sessions.deleteMany({ generatedBy: oid(wardenId) });
    await db.collection("notifications").deleteMany({ recipient: { $in: ids.map(oid) } });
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
