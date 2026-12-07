// lib/super-admin-report-data.ts
//
// Generate Report — Phase 2. Server-side data builders for the five Super
// Admin reports. Callers must have connected to the database first and must
// have checked requireSuperAdmin(). Everything here is READ-ONLY.
//
// Nothing is duplicated from the existing features — the same models and
// shared helpers are reused so the numbers always agree with the existing pages:
//   • Attendance   → lib/attendance-report.ts (classifyStudents,
//                    attendancePercentage, labels) = the View Attendance rules,
//                    applied to every session in the chosen date range.
//   • Students     → User model + lib/student-attendance.ts +
//                    lib/super-admin-students.ts (same filters / attendance %).
//   • Rooms/blocks → lib/hostel-block-data.ts + lib/hostel-rooms.ts
//                    (occupancy is derived from students, never stored).
//   • Wardens      → User model (role "warden", hostelBlock).
//   • Overall      → combines the builders above; each figure is counted once.
import { AttendanceRecord } from "@/models/AttendanceRecord";
import { AttendanceSession } from "@/models/AttendanceSession";
import { Room } from "@/models/Room";
import { User } from "@/models/User";
import {
  attendancePercentage,
  classifyStudents,
  formatDateTime,
  formatSessionDate,
  type AttendanceStatus,
  type RecordLite,
} from "@/lib/attendance-report";
import {
  buildBlockSummaries,
  escapeRegex,
  getStudentCountsByRoom,
  listBlockNames,
} from "@/lib/hostel-block-data";
import {
  compareRoomNumbers,
  getOccupancyPercent,
  getRoomStatus,
  ROOM_STATUS_LABEL,
  summarizeRooms,
  type RoomRow,
  type RoomStatus,
} from "@/lib/hostel-rooms";
import { computeStudentAttendance, type AttendanceRecordLite } from "@/lib/student-attendance";
import { formatDate, getAttendancePercent } from "@/lib/super-admin-students";
import {
  FILTER_LABELS,
  REPORT_CATEGORIES,
  REPORT_PAGE_SIZE,
  type ReportCategoryId,
  type ReportCell,
  type ReportFilterKey,
  type ReportOptions,
  type ReportResponse,
  type ReportSummaryItem,
} from "@/lib/super-admin-reports";

/** Validated filter values (see the route's zod schema). "all" / "" = no filter. */
export interface ReportQuery {
  dateFrom: string;
  dateTo: string;
  block: string;
  department: string;
  year: string;
  status: string;
  /** Free-text search (student / warden / room), "" = none. */
  search: string;
  page: number;
  /** Export mode: return every filtered row instead of one page. */
  all: boolean;
}

/** A single attendance report never classifies more than this many sessions. */
const MAX_SESSIONS = 200;

const HAS_ROOM = { roomNumber: { $exists: true, $ne: "" } };
// The User schema has no deactivation field, so every account is active and
// "inactive" matches nobody — the same rule the View Student Report uses.
const MATCH_NOBODY = { _id: { $exists: false } };

const nf = (n: number) => n.toLocaleString("en-IN");
const pct = (value: number | null) => (value === null ? "—" : `${value}%`);

function cleanList(values: unknown[]): string[] {
  return Array.from(
    new Set(values.map((v) => (typeof v === "string" ? v.trim() : "")).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
}

/** `all` (export mode) returns every filtered row in one go; otherwise one page. */
type Paging = Pick<ReportQuery, "page" | "all">;

/** Safety cap for a single export so one request can never load an unbounded table. */
const EXPORT_MAX_ROWS = 50000;

function pagination(total: number, q: Paging) {
  if (q.all) return { total, page: 1, limit: Math.max(1, total), totalPages: 1 };
  return {
    total,
    page: q.page,
    limit: REPORT_PAGE_SIZE,
    totalPages: Math.max(1, Math.ceil(total / REPORT_PAGE_SIZE)),
  };
}

function slicePage<T>(items: T[], q: Paging): T[] {
  if (q.all) return items;
  const start = (q.page - 1) * REPORT_PAGE_SIZE;
  return items.slice(start, start + REPORT_PAGE_SIZE);
}

const dbSkip = (q: Paging) => (q.all ? 0 : (q.page - 1) * REPORT_PAGE_SIZE);
const dbLimit = (q: Paging) => (q.all ? EXPORT_MAX_ROWS : REPORT_PAGE_SIZE);
const capNote = (total: number, q: Paging): string[] =>
  q.all && total > EXPORT_MAX_ROWS
    ? [`Only the first ${nf(EXPORT_MAX_ROWS)} of ${nf(total)} rows are included. Narrow the filters to export the rest.`]
    : [];

function categoryOf(type: ReportCategoryId) {
  const category = REPORT_CATEGORIES.find((c) => c.id === type);
  if (!category) throw new Error(`Unknown report type: ${type}`);
  return category;
}

function appliedFilters(
  type: ReportCategoryId,
  q: ReportQuery,
  statusLabels?: Record<string, string>
): { label: string; value: string }[] {
  const out: { label: string; value: string }[] = [];
  for (const key of categoryOf(type).filters as ReportFilterKey[]) {
    const raw = q[key];
    let value = raw && raw !== "all" ? raw : "All";
    if (key === "status" && raw !== "all") value = statusLabels?.[raw] ?? raw;
    if (key === "dateFrom" || key === "dateTo") {
      value = raw ? formatSessionDate(raw) : "Not set";
    }
    out.push({ label: FILTER_LABELS[key], value });
  }
  if (q.search && type !== "overall") out.push({ label: "Search", value: q.search });
  return out;
}

function base(type: ReportCategoryId, q: ReportQuery, statusLabels?: Record<string, string>) {
  return {
    type,
    title: categoryOf(type).title,
    generatedAt: formatDateTime(new Date().toISOString()) ?? "",
    appliedFilters: appliedFilters(type, q, statusLabels),
  };
}

// ---------------------------------------------------------------- options

export async function loadReportOptions(): Promise<ReportOptions> {
  const [blocks, departments, years] = await Promise.all([
    listBlockNames(),
    User.distinct("department", { role: "student" }),
    User.distinct("year", { role: "student" }),
  ]);
  return { blocks, departments: cleanList(departments), years: cleanList(years) };
}

// ------------------------------------------------------------- attendance

interface AttendanceEntry {
  sessionIndex: number;
  studentIndex: number;
  status: AttendanceStatus;
}

interface AttendanceRangeResult {
  totalSessions: number;
  sessions: { id: string; date: string; createdAt: Date }[];
  students: {
    id: string;
    fullName: string;
    registerNumber: string;
    hostelBlock: string;
    roomNumber: string;
  }[];
  entries: AttendanceEntry[];
  totals: { eligible: number; present: number; late: number; absent: number };
}

/**
 * Applies the View Attendance classification (lib/attendance-report.ts) to
 * every session in the date range: a student is EXPECTED at a session when
 * their account existed when it was generated, and is not expected again if
 * they already attended the same date through another session. One "entry" =
 * one expected student at one session.
 */
async function loadAttendanceRange(q: ReportQuery): Promise<AttendanceRangeResult> {
  const sessionFilter: Record<string, unknown> = {};
  if (q.dateFrom || q.dateTo) {
    sessionFilter.date = {
      ...(q.dateFrom ? { $gte: q.dateFrom } : {}),
      ...(q.dateTo ? { $lte: q.dateTo } : {}),
    };
  }
  const studentFilter: Record<string, unknown> = { role: "student" };
  if (q.block !== "all") studentFilter.hostelBlock = q.block;
  if (q.search) {
    const pattern = new RegExp(escapeRegex(q.search), "i");
    studentFilter.$or = [{ fullName: pattern }, { registerNumber: pattern }];
  }

  const [totalSessions, sessionDocs, studentDocs] = await Promise.all([
    AttendanceSession.countDocuments(sessionFilter),
    AttendanceSession.find(sessionFilter)
      .sort({ date: -1, createdAt: -1 })
      .limit(MAX_SESSIONS)
      .select("date createdAt generatedAt")
      .lean(),
    User.find(studentFilter)
      .select("fullName registerNumber hostelBlock roomNumber createdAt")
      .sort({ fullName: 1, _id: 1 })
      .lean(),
  ]);

  const now = Date.now();
  const sessions = sessionDocs.map((s) => ({
    id: s._id.toString(),
    date: s.date,
    createdAt: new Date(s.createdAt ?? s.generatedAt ?? now),
  }));
  const students = studentDocs.map((u) => ({
    id: u._id.toString(),
    fullName: u.fullName,
    registerNumber: u.registerNumber?.trim() ?? "",
    hostelBlock: u.hostelBlock?.trim() ?? "",
    roomNumber: u.roomNumber?.trim() ?? "",
    createdAtMs: u.createdAt ? new Date(u.createdAt).getTime() : null,
  }));

  const totals = { eligible: 0, present: 0, late: 0, absent: 0 };
  const entries: AttendanceEntry[] = [];
  if (sessions.length === 0 || students.length === 0) {
    return { totalSessions, sessions, students, entries, totals };
  }

  const dates = Array.from(new Set(sessions.map((s) => s.date)));
  const recordDocs = await AttendanceRecord.find({ date: { $in: dates } })
    .select("student attendanceSession status markedAt date")
    .lean();
  const recordsByDate = new Map<string, RecordLite[]>();
  for (const r of recordDocs) {
    const list = recordsByDate.get(r.date) ?? [];
    list.push({
      student: r.student.toString(),
      sessionId: r.attendanceSession.toString(),
      status: r.status,
      markedAtMs: new Date(r.markedAt).getTime(),
    });
    recordsByDate.set(r.date, list);
  }
  const indexById = new Map(students.map((s, i) => [s.id, i]));

  sessions.forEach((session, sessionIndex) => {
    const generatedMs = session.createdAt.getTime();
    const expectedIds = students
      .filter((s) => s.createdAtMs === null || s.createdAtMs <= generatedMs)
      .map((s) => s.id);
    const cls = classifyStudents(expectedIds, recordsByDate.get(session.date) ?? [], session.id);

    totals.eligible += cls.eligible.length;
    totals.present += cls.present.length;
    totals.late += cls.late.length;
    totals.absent += cls.absent.length;

    // Keep students in name order within a session.
    const bucket = new Map<number, AttendanceStatus>();
    const mark = (ids: string[], status: AttendanceStatus) => {
      for (const id of ids) {
        const i = indexById.get(id);
        if (i !== undefined) bucket.set(i, status);
      }
    };
    mark(cls.present, "present");
    mark(cls.late, "late");
    mark(cls.absent, "absent");
    Array.from(bucket.keys())
      .sort((a, b) => a - b)
      .forEach((studentIndex) => {
        entries.push({ sessionIndex, studentIndex, status: bucket.get(studentIndex) as AttendanceStatus });
      });
  });

  return { totalSessions, sessions, students, entries, totals };
}

function attendanceSummary(range: AttendanceRangeResult, group?: string): ReportSummaryItem[] {
  const { totals, sessions, totalSessions } = range;
  const attended = totals.present + totals.late;
  const g = group ? { group } : {};
  return [
    {
      id: "sessions",
      label: "Attendance Sessions",
      value: nf(sessions.length),
      caption:
        totalSessions > sessions.length ? `latest ${sessions.length} of ${nf(totalSessions)}` : "in selected period",
      ...g,
    },
    { id: "entries", label: "Attendance Entries", value: nf(totals.eligible), caption: "expected student check-ins", ...g },
    { id: "present", label: "Present", value: nf(totals.present), ...g },
    { id: "late", label: "Late", value: nf(totals.late), ...g },
    { id: "absent", label: "Absent", value: nf(totals.absent), ...g },
    {
      id: "attendance-pct",
      label: "Attendance %",
      value: pct(attendancePercentage(attended, totals.eligible)),
      caption: "present + late",
      ...g,
    },
  ];
}

function rangeNote(range: AttendanceRangeResult): string[] {
  return range.totalSessions > range.sessions.length
    ? [`Only the latest ${range.sessions.length} of ${nf(range.totalSessions)} sessions in this period are included. Narrow the date range to see the rest.`]
    : [];
}

async function buildAttendanceReport(q: ReportQuery): Promise<ReportResponse> {
  const range = await loadAttendanceRange(q);

  // Student-wise view: one row per student, counting the sessions they were
  // expected at (same classification as the summary, so the rows add up to it).
  const perStudent = new Map<number, { present: number; late: number; absent: number }>();
  for (const e of range.entries) {
    const row = perStudent.get(e.studentIndex) ?? { present: 0, late: 0, absent: 0 };
    row[e.status] += 1;
    perStudent.set(e.studentIndex, row);
  }
  const studentRows = Array.from(perStudent.entries())
    .sort((a, b) => a[0] - b[0]) // students are already in name order
    // Status filter: students with at least one entry of that status in the period.
    .filter(([, c]) => q.status === "all" || c[q.status as AttendanceStatus] > 0);

  const rows = slicePage(studentRows, q).map(([studentIndex, c]) => {
    const student = range.students[studentIndex];
    const expected = c.present + c.late + c.absent;
    return {
      student: student?.fullName ?? null,
      registerNumber: student?.registerNumber || null,
      block: student?.hostelBlock || null,
      room: student?.roomNumber || null,
      expected,
      present: c.present,
      late: c.late,
      absent: c.absent,
      attendance: pct(attendancePercentage(c.present + c.late, expected)),
    } satisfies Record<string, ReportCell>;
  });

  return {
    ...base("attendance", q, { present: "Present", late: "Late", absent: "Absent" }),
    summary: attendanceSummary(range),
    table: {
      title: "Student-wise Attendance",
      columns: [
        { key: "student", label: "Student" },
        { key: "registerNumber", label: "Register No." },
        { key: "block", label: "Block" },
        { key: "room", label: "Room" },
        { key: "expected", label: "Sessions", align: "right" },
        { key: "present", label: "Present", align: "right" },
        { key: "late", label: "Late", align: "right" },
        { key: "absent", label: "Absent", align: "right" },
        { key: "attendance", label: "Attendance", align: "right", format: "percent" },
      ],
      rows,
    },
    pagination: pagination(studentRows.length, q),
    notes: rangeNote(range),
    isEmpty: range.entries.length === 0,
  };
}

// --------------------------------------------------------------- students

async function buildStudentReport(q: ReportQuery): Promise<ReportResponse> {
  const and: Record<string, unknown>[] = [{ role: "student" }];
  if (q.department !== "all") and.push({ department: q.department });
  if (q.year !== "all") and.push({ year: q.year });
  if (q.block !== "all") and.push({ hostelBlock: q.block });
  if (q.status === "inactive") and.push(MATCH_NOBODY);
  if (q.search) {
    const pattern = new RegExp(escapeRegex(q.search), "i");
    and.push({ $or: [{ fullName: pattern }, { registerNumber: pattern }, { email: pattern }] });
  }
  const filter = { $and: and };

  const [total, allocated, docs] = await Promise.all([
    User.countDocuments(filter),
    User.countDocuments({ $and: [...and, HAS_ROOM] }),
    User.find(filter)
      .select("fullName registerNumber department year hostelBlock roomNumber")
      .sort({ fullName: 1, _id: 1 })
      .skip(dbSkip(q))
      .limit(dbLimit(q))
      .lean(),
  ]);

  // Attendance for just this page of students — same rule as View Student Report.
  const ids = docs.map((d) => d._id);
  const [records, sessionDates] = await Promise.all([
    ids.length
      ? AttendanceRecord.find({ student: { $in: ids } }).select("student date status").lean()
      : Promise.resolve([]),
    AttendanceSession.distinct("date"),
  ]);
  const byStudent = new Map<string, AttendanceRecordLite[]>();
  for (const r of records) {
    const key = r.student.toString();
    const list = byStudent.get(key) ?? [];
    list.push({ date: r.date, status: r.status });
    byStudent.set(key, list);
  }
  const dates = cleanList(sessionDates);

  const rows = docs.map((d) => ({
    student: d.fullName,
    registerNumber: d.registerNumber?.trim() || null,
    department: d.department?.trim() || null,
    year: d.year?.trim() || null,
    block: d.hostelBlock?.trim() || null,
    room: d.roomNumber?.trim() || null,
    attendance: pct(
      getAttendancePercent(computeStudentAttendance(byStudent.get(d._id.toString()) ?? [], dates))
    ),
  }));

  return {
    ...base("students", q, { active: "Active", inactive: "Inactive" }),
    summary: [
      { id: "total", label: "Total Students", value: nf(total), caption: "matching the filters" },
      { id: "allocated", label: "Allocated", value: nf(allocated), caption: "assigned to a room" },
      { id: "unallocated", label: "Unallocated", value: nf(total - allocated), caption: "no room assigned" },
      { id: "active", label: "Active Students", value: nf(q.status === "inactive" ? 0 : total), caption: "currently active" },
    ],
    table: {
      columns: [
        { key: "student", label: "Student" },
        { key: "registerNumber", label: "Register No." },
        { key: "department", label: "Department" },
        { key: "year", label: "Year" },
        { key: "block", label: "Block" },
        { key: "room", label: "Room" },
        { key: "attendance", label: "Attendance", align: "right", format: "percent" },
      ],
      rows,
    },
    pagination: pagination(total, q),
    notes: capNote(total, q),
    isEmpty: total === 0,
  };
}

// ---------------------------------------------------------- hostel & room

async function loadRooms(): Promise<RoomRow[]> {
  const [rooms, counts] = await Promise.all([
    Room.find({}).select("roomNumber hostelBlock capacity").lean(),
    getStudentCountsByRoom(),
  ]);
  return rooms.map((r) => {
    const roomNumber = r.roomNumber.trim();
    return {
      id: r._id.toString(),
      roomNumber,
      hostelBlock: r.hostelBlock.trim(),
      capacity: Number.isFinite(r.capacity) ? r.capacity : 0,
      occupied: counts.get(roomNumber) ?? 0,
    };
  });
}

async function buildHostelRoomReport(q: ReportQuery): Promise<ReportResponse> {
  const [allRooms, blockNames, counts, occupantDocs] = await Promise.all([
    loadRooms(),
    listBlockNames(),
    getStudentCountsByRoom(),
    // Who is allocated where: the same User.roomNumber rule the occupancy uses.
    User.find({ role: "student", ...HAS_ROOM })
      .select("fullName registerNumber roomNumber")
      .sort({ fullName: 1, _id: 1 })
      .lean(),
  ]);

  const occupantsByRoom = new Map<string, { name: string; reg: string }[]>();
  for (const u of occupantDocs) {
    const key = (u.roomNumber ?? "").trim();
    const list = occupantsByRoom.get(key) ?? [];
    list.push({ name: u.fullName, reg: u.registerNumber?.trim() ?? "" });
    occupantsByRoom.set(key, list);
  }
  const needle = q.search.toLowerCase();

  const rooms = allRooms
    .filter((r) => q.block === "all" || r.hostelBlock === q.block)
    .filter((r) => q.status === "all" || getRoomStatus(r) === q.status)
    .filter(
      (r) =>
        !needle ||
        r.roomNumber.toLowerCase().includes(needle) ||
        r.hostelBlock.toLowerCase().includes(needle) ||
        (occupantsByRoom.get(r.roomNumber) ?? []).some(
          (o) => o.name.toLowerCase().includes(needle) || o.reg.toLowerCase().includes(needle)
        )
    )
    .sort(
      (a, b) =>
        a.hostelBlock.localeCompare(b.hostelBlock, undefined, { numeric: true, sensitivity: "base" }) ||
        compareRoomNumbers(a, b)
    );

  const totals = summarizeRooms(rooms);
  const unfiltered = q.block === "all" && q.status === "all" && !q.search;
  const occupiedRooms = rooms.filter((r) => r.occupied > 0).length;
  const blockCount = unfiltered ? blockNames.length : new Set(rooms.map((r) => r.hostelBlock)).size;

  const notes: string[] = [];
  if (unfiltered) {
    // Students whose room number doesn't match any registered room aren't in
    // any room's occupancy — say so instead of silently hiding them.
    let allocatedStudents = 0;
    counts.forEach((n) => (allocatedStudents += n));
    const unmatched = allocatedStudents - totals.occupiedBeds;
    if (unmatched > 0) {
      notes.push(
        `${nf(unmatched)} allocated ${unmatched === 1 ? "student has" : "students have"} a room number that doesn't match any registered room, so ${unmatched === 1 ? "is" : "are"} not counted in occupied beds.`
      );
    }
  }

  const rows = slicePage(rooms, q).map((r) => ({
    room: r.roomNumber,
    block: r.hostelBlock,
    capacity: r.capacity,
    occupied: r.occupied,
    available: Math.max(0, r.capacity - r.occupied),
    occupancy: pct(getOccupancyPercent(r)),
    status: ROOM_STATUS_LABEL[getRoomStatus(r)],
    students:
      (occupantsByRoom.get(r.roomNumber) ?? [])
        .map((o) => (o.reg ? `${o.name} (${o.reg})` : o.name))
        .join(", ") || null,
  }));

  return {
    ...base("hostel-rooms", q, ROOM_STATUS_LABEL as Record<RoomStatus, string>),
    summary: [
      { id: "blocks", label: "Hostel Blocks", value: nf(blockCount) },
      { id: "rooms", label: "Total Rooms", value: nf(totals.totalRooms) },
      { id: "occupied-rooms", label: "Occupied Rooms", value: nf(occupiedRooms), caption: "at least one student" },
      { id: "available-rooms", label: "Available Rooms", value: nf(totals.totalRooms - occupiedRooms), caption: "no students" },
      { id: "capacity", label: "Total Capacity", value: nf(totals.totalCapacity), caption: "beds" },
      { id: "occupied", label: "Occupied Beds", value: nf(totals.occupiedBeds) },
      { id: "available", label: "Available Beds", value: nf(totals.availableBeds) },
      {
        id: "occupancy",
        label: "Occupancy",
        value: totals.totalCapacity === 0 ? "—" : `${totals.occupancyPercent}%`,
        caption: "occupied / capacity",
      },
    ],
    table: {
      columns: [
        { key: "room", label: "Room" },
        { key: "block", label: "Block" },
        { key: "capacity", label: "Capacity", align: "right" },
        { key: "occupied", label: "Occupied", align: "right" },
        { key: "available", label: "Available", align: "right" },
        { key: "occupancy", label: "Occupancy", align: "right", format: "percent" },
        { key: "status", label: "Status", kind: "status" },
        { key: "students", label: "Allocated Students" },
      ],
      rows,
    },
    pagination: pagination(rooms.length, q),
    notes,
    isEmpty: rooms.length === 0,
  };
}

// ---------------------------------------------------------------- wardens

async function buildWardenReport(q: ReportQuery): Promise<ReportResponse> {
  const and: Record<string, unknown>[] = [{ role: "warden" }];
  if (q.block !== "all") and.push({ hostelBlock: q.block });
  if (q.status === "inactive") and.push(MATCH_NOBODY);
  if (q.search) {
    const pattern = new RegExp(escapeRegex(q.search), "i");
    and.push({ $or: [{ fullName: pattern }, { email: pattern }] });
  }
  const filter = { $and: and };

  const [total, docs, wardenBlocks, blockNames] = await Promise.all([
    User.countDocuments(filter),
    User.find(filter)
      .select("fullName email phone hostelBlock createdAt")
      .sort({ fullName: 1, _id: 1 })
      .skip(dbSkip(q))
      .limit(dbLimit(q))
      .lean(),
    User.distinct("hostelBlock", filter),
    listBlockNames(),
  ]);

  const covered = new Set(cleanList(wardenBlocks));
  const summary: ReportSummaryItem[] = [
    { id: "total", label: "Total Wardens", value: nf(total), caption: "matching the filters" },
    { id: "active", label: "Active Wardens", value: nf(q.status === "inactive" ? 0 : total), caption: "currently active" },
    { id: "covered", label: "Blocks Covered", value: nf(covered.size), caption: "with a warden" },
  ];
  if (q.block === "all" && q.status !== "inactive") {
    // Compared against ALL wardens, so it is only meaningful with no block filter.
    summary.push({
      id: "uncovered",
      label: "Blocks Without Warden",
      value: nf(blockNames.filter((b) => !covered.has(b)).length),
      caption: `of ${nf(blockNames.length)} blocks`,
    });
  }

  const rows = docs.map((d) => ({
    warden: d.fullName,
    email: d.email,
    phone: d.phone?.trim() || null,
    block: d.hostelBlock?.trim() || null,
    status: "Active",
    joined: formatDate(d.createdAt ? new Date(d.createdAt).toISOString() : null),
  }));

  return {
    ...base("wardens", q, { active: "Active", inactive: "Inactive" }),
    summary,
    table: {
      columns: [
        { key: "warden", label: "Warden" },
        { key: "email", label: "Email" },
        { key: "phone", label: "Phone" },
        { key: "block", label: "Assigned Block" },
        { key: "status", label: "Status", kind: "status" },
        { key: "joined", label: "Joined", format: "date" },
      ],
      rows,
    },
    pagination: pagination(total, q),
    notes: capNote(total, q),
    isEmpty: total === 0,
  };
}

// ---------------------------------------------------------------- overall

async function buildOverallReport(q: ReportQuery): Promise<ReportResponse> {
  const [blocks, range, totalStudents, allocatedStudents, totalWardens, studentsByBlock] =
    await Promise.all([
      buildBlockSummaries(),
      loadAttendanceRange({ ...q, block: "all", status: "all", search: "" }),
      User.countDocuments({ role: "student" }),
      User.countDocuments({ role: "student", ...HAS_ROOM }),
      User.countDocuments({ role: "warden" }),
      User.aggregate<{ _id: string | null; count: number }>([
        { $match: { role: "student" } },
        { $group: { _id: "$hostelBlock", count: { $sum: 1 } } },
      ]),
    ]);

  // Rooms are partitioned by block name, so summing the per-block figures
  // counts every room, bed and occupant exactly once.
  const rooms = blocks.reduce(
    (acc, b) => ({
      rooms: acc.rooms + b.totalRooms,
      capacity: acc.capacity + b.totalCapacity,
      occupied: acc.occupied + b.occupiedBeds,
      available: acc.available + b.availableBeds,
      wardens: acc.wardens + b.wardens,
    }),
    { rooms: 0, capacity: 0, occupied: 0, available: 0, wardens: 0 }
  );
  const occupancy = rooms.capacity === 0 ? null : Math.min(100, Math.round((rooms.occupied / rooms.capacity) * 100));
  const blocksWithoutWarden = blocks.filter((b) => b.wardens === 0).length;

  const studentsInBlock = new Map<string, number>();
  let noBlock = 0;
  for (const row of studentsByBlock) {
    const name = typeof row._id === "string" ? row._id.trim() : "";
    if (!name) noBlock += row.count;
    else studentsInBlock.set(name, (studentsInBlock.get(name) ?? 0) + row.count);
  }

  const summary: ReportSummaryItem[] = [
    { id: "students", label: "Total Students", value: nf(totalStudents), group: "Students" },
    { id: "allocated", label: "Allocated", value: nf(allocatedStudents), caption: "assigned to a room", group: "Students" },
    { id: "unallocated", label: "Unallocated", value: nf(totalStudents - allocatedStudents), caption: "no room assigned", group: "Students" },
    { id: "blocks", label: "Hostel Blocks", value: nf(blocks.length), group: "Hostel & Rooms" },
    { id: "rooms", label: "Total Rooms", value: nf(rooms.rooms), group: "Hostel & Rooms" },
    { id: "capacity", label: "Total Capacity", value: nf(rooms.capacity), caption: "beds", group: "Hostel & Rooms" },
    { id: "occupied", label: "Occupied Beds", value: nf(rooms.occupied), group: "Hostel & Rooms" },
    { id: "available", label: "Available Beds", value: nf(rooms.available), group: "Hostel & Rooms" },
    { id: "occupancy", label: "Occupancy", value: pct(occupancy), caption: "occupied / capacity", group: "Hostel & Rooms" },
    { id: "wardens", label: "Total Wardens", value: nf(totalWardens), group: "Wardens" },
    { id: "uncovered", label: "Blocks Without Warden", value: nf(blocksWithoutWarden), caption: `of ${nf(blocks.length)} blocks`, group: "Wardens" },
    ...attendanceSummary(range, "Attendance"),
  ];

  const notes = [...rangeNote(range)];
  const unmatched = allocatedStudents - rooms.occupied;
  if (unmatched > 0) {
    notes.push(
      `${nf(unmatched)} allocated ${unmatched === 1 ? "student has" : "students have"} a room number that doesn't match any registered room, so ${unmatched === 1 ? "is" : "are"} not counted in occupied beds.`
    );
  }
  if (noBlock > 0) {
    notes.push(`${nf(noBlock)} ${noBlock === 1 ? "student has" : "students have"} no hostel block assigned and ${noBlock === 1 ? "is" : "are"} not in the block table.`);
  }
  if (rooms.wardens < totalWardens) {
    notes.push(`${nf(totalWardens - rooms.wardens)} ${totalWardens - rooms.wardens === 1 ? "warden has" : "wardens have"} no hostel block assigned.`);
  }
  notes.push(
    q.dateFrom || q.dateTo
      ? "The date range applies to the attendance figures only; every other figure is current."
      : "Attendance covers all recorded sessions; every other figure is current."
  );

  const rows = blocks.map((b) => ({
    block: b.name,
    students: studentsInBlock.get(b.name) ?? 0,
    wardens: b.wardens,
    rooms: b.totalRooms,
    capacity: b.totalCapacity,
    occupied: b.occupiedBeds,
    occupancy: b.totalCapacity === 0 ? "—" : `${b.occupancyPercent}%`,
  }));

  return {
    ...base("overall", q),
    summary,
    table: {
      title: "Block-wise Breakdown",
      columns: [
        { key: "block", label: "Block" },
        { key: "students", label: "Students", align: "right" },
        { key: "wardens", label: "Wardens", align: "right" },
        { key: "rooms", label: "Rooms", align: "right" },
        { key: "capacity", label: "Capacity", align: "right" },
        { key: "occupied", label: "Occupied", align: "right" },
        { key: "occupancy", label: "Occupancy", align: "right", format: "percent" },
      ],
      rows,
    },
    pagination: pagination(rows.length, { page: 1, all: true }),
    notes,
    isEmpty:
      totalStudents === 0 && totalWardens === 0 && blocks.length === 0 && range.sessions.length === 0,
  };
}

// ------------------------------------------------------------------ entry

export async function buildReport(type: ReportCategoryId, q: ReportQuery): Promise<ReportResponse> {
  switch (type) {
    case "attendance":
      return buildAttendanceReport(q);
    case "students":
      return buildStudentReport(q);
    case "hostel-rooms":
      return buildHostelRoomReport(q);
    case "wardens":
      return buildWardenReport(q);
    case "overall":
      return buildOverallReport(q);
  }
}
