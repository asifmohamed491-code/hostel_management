// PREVIEW (Phase 1) data and calculations for the Occupancy and Maintenance reports.
// Nothing here comes from the hostel database, and it is separate from the real
// maintenance requests: preview request ids start with "PV-" and are never saved.
import { getRoomStatus } from "@/lib/hostel-rooms";
import {
  FINAL_STATUSES,
  HOSTEL_WIDE,
  MAINT_CATEGORIES,
  OPEN_STATUSES,
  type HistoryEntry,
  type MaintCategory,
  type MaintRequest,
  type MaintStatus,
} from "@/lib/maintenance";

/** Small deterministic generator so the preview looks the same on every refresh. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export const safePct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
export const fmtPct = (n: number) => `${n.toFixed(1)}%`;

// ------------------------------------------------------------------ occupancy
export interface PreviewRoom {
  roomNumber: string;
  block: string;
  /** 0 = ground floor. */
  floor: number;
  capacity: number;
  occupied: number;
}

export type OccupancyStatus = "full" | "partial" | "vacant";
export const OCCUPANCY_LABEL: Record<OccupancyStatus, string> = {
  full: "Fully Occupied",
  partial: "Partially Occupied",
  vacant: "Vacant",
};

export function occupancyStatus(room: Pick<PreviewRoom, "capacity" | "occupied">): OccupancyStatus {
  const s = getRoomStatus(room); // the project's existing rule
  return s === "full" ? "full" : s === "partial" ? "partial" : "vacant";
}

export function previewRooms(): PreviewRoom[] {
  const rand = seeded(2026);
  const rooms: PreviewRoom[] = [];
  const capacities = [2, 3, 4, 4, 3, 2, 4, 3];
  for (const letter of ["A", "B", "C"]) {
    for (let floor = 0; floor < 3; floor += 1) {
      capacities.forEach((capacity, i) => {
        const r = rand();
        const occupied = r < 0.18 ? 0 : r < 0.62 ? capacity : 1 + Math.floor(rand() * (capacity - 1));
        rooms.push({ roomNumber: `${letter}-${floor + 1}${String(i + 1).padStart(2, "0")}`, block: `Block ${letter}`, floor, capacity, occupied: Math.min(occupied, capacity) });
      });
    }
  }
  return rooms;
}

export interface OccupancyTotals {
  blocks: number;
  rooms: number;
  capacity: number;
  occupied: number;
  available: number;
  pct: number;
}

export function occupancyTotals(rooms: PreviewRoom[]): OccupancyTotals {
  const capacity = rooms.reduce((n, r) => n + r.capacity, 0);
  const occupied = rooms.reduce((n, r) => n + r.occupied, 0);
  return {
    blocks: new Set(rooms.map((r) => r.block)).size,
    rooms: rooms.length,
    capacity,
    occupied,
    available: capacity - occupied,
    pct: safePct(occupied, capacity),
  };
}

export function occupancyBy(rooms: PreviewRoom[], key: "block" | "floor") {
  const groups = new Map<string | number, PreviewRoom[]>();
  for (const r of rooms) groups.set(r[key], [...(groups.get(r[key]) ?? []), r]);
  return [...groups.entries()]
    .sort((a, b) => (a[0] > b[0] ? 1 : -1))
    .map(([name, list]) => ({ name, ...occupancyTotals(list), statuses: statusCounts(list) }));
}

export function statusCounts(rooms: PreviewRoom[]): Record<OccupancyStatus, number> {
  const counts = { full: 0, partial: 0, vacant: 0 };
  for (const r of rooms) counts[occupancyStatus(r)] += 1;
  return counts;
}

// ---------------------------------------------------------------- maintenance
const BLOCKS = ["Block A", "Block B", "Block C", HOSTEL_WIDE];
const TITLES: Record<MaintCategory, string[]> = {
  Electrical: ["Ceiling fan not working", "Tube light flickering", "Socket sparking"],
  Plumbing: ["Tap leaking", "Blocked drain", "Low water pressure"],
  Furniture: ["Broken study chair", "Loose cot frame", "Cupboard door stuck"],
  Cleaning: ["Corridor cleaning needed", "Water tank cleaning", "Pest control"],
  "Internet / Network": ["Wi-Fi not reachable", "Slow internet", "Router offline"],
  Bathroom: ["Bathroom door lock broken", "Shower not working", "Flush tank leaking"],
  "Room Maintenance": ["Window glass cracked", "Wall paint peeling", "Door hinge loose"],
  Other: ["General repair request", "Notice board damaged", "Gate latch broken"],
};

/** Preview requests over the last six months: all categories, blocks and statuses. */
export function previewRequests(now: Date = new Date()): MaintRequest[] {
  const rand = seeded(7);
  const out: MaintRequest[] = [];
  const day = 86_400_000;

  for (let i = 0; i < 72; i += 1) {
    const monthsBack = i < 6 ? i : Math.floor(rand() * rand() * 6); // more requests in recent months
    const base = new Date(now.getFullYear(), now.getMonth() - monthsBack, 1);
    const maxDay = monthsBack === 0 ? Math.max(1, now.getDate()) : 28;
    const created = new Date(base.getFullYear(), base.getMonth(), 1 + Math.floor(rand() * maxDay), 9 + Math.floor(rand() * 9));
    if (created > now) created.setTime(now.getTime() - day);

    const category = MAINT_CATEGORIES[i % MAINT_CATEGORIES.length]!;
    const block = BLOCKS[Math.floor(rand() * 10) % 10 === 9 ? 3 : Math.floor(rand() * 3)]!;
    const byStudent = rand() < 0.7;
    const final = monthsBack >= 2 ? rand() < 0.92 : rand() < 0.45;
    const roll = rand();
    // The first five rows force every status to appear.
    const forced: MaintStatus[] = ["submitted", "in_progress", "resolved", "rejected", "cancelled"];
    const status: MaintStatus =
      i < 5 ? forced[i]! : final ? (roll < 0.7 ? "resolved" : roll < 0.85 ? "rejected" : "cancelled") : roll < 0.5 ? "submitted" : "in_progress";
    const letter = block.endsWith("A") ? "A" : block.endsWith("B") ? "B" : "C";
    const who = byStudent ? `Sample Student ${1 + (i % 9)}` : "Sample Warden";
    const at = (hours: number) => new Date(Math.min(now.getTime(), created.getTime() + hours * 3_600_000)).toISOString();

    const history: HistoryEntry[] = [{ kind: "created", status: "submitted", at: created.toISOString(), by: who }];
    if (status !== "submitted" && status !== "cancelled" && !(status === "rejected" && rand() < 0.5)) history.push({ kind: "status", status: "in_progress", at: at(20), by: "Sample Warden" });
    const closing = status === "resolved" ? "Fixed and tested." : status === "rejected" ? "Not covered by hostel maintenance." : undefined;
    if (FINAL_STATUSES.includes(status)) history.push({ kind: "status", status, at: at(24 + Math.floor(rand() * 96)), by: status === "cancelled" ? who : "Sample Warden", ...(closing ? { note: closing } : {}) });
    const last = history[history.length - 1]!;

    const titles = TITLES[category];
    out.push({
      id: `PV-${1001 + i}`,
      title: titles[Math.floor(rand() * titles.length)]!,
      category,
      description: `Preview request for ${category.toLowerCase()}.`,
      priority: rand() < 0.25 ? "urgent" : "normal",
      status,
      block,
      room: block === HOSTEL_WIDE ? null : byStudent ? `${letter}-${1 + Math.floor(rand() * 3)}0${1 + Math.floor(rand() * 8)}` : rand() < 0.5 ? "Corridor" : null,
      createdBy: { kind: byStudent ? "student" : "warden", name: who, registerNumber: byStudent ? `SAMPLE${String(1 + (i % 9)).padStart(3, "0")}` : null },
      createdAt: created.toISOString(),
      updatedAt: last.at,
      completedAt: FINAL_STATUSES.includes(status) ? last.at : null,
      remarks: null,
      rejectionReason: status === "rejected" ? closing! : null,
      resolutionNote: status === "resolved" ? closing! : null,
      history,
      version: 1,
    });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface MaintFilters {
  from: string;
  to: string;
  block: string;
  category: string;
  priority: string;
  status: string;
  query: string;
}
export const NO_MAINT_FILTERS: MaintFilters = { from: "", to: "", block: "all", category: "all", priority: "all", status: "all", query: "" };

const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** `skipBlock` leaves the block filter out, so the block table can still show every block. */
export function filterRequests(rows: MaintRequest[], f: MaintFilters, skipBlock = false): MaintRequest[] {
  const needle = f.query.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!f.from || dayKey(r.createdAt) >= f.from) &&
      (!f.to || dayKey(r.createdAt) <= f.to) &&
      (skipBlock || f.block === "all" || r.block === f.block) &&
      (f.category === "all" || r.category === f.category) &&
      (f.priority === "all" || r.priority === f.priority) &&
      (f.status === "all" || r.status === f.status) &&
      (!needle || [r.id, r.title, r.createdBy.name].some((v) => v.toLowerCase().includes(needle)))
  );
}

export interface StatusCounts {
  total: number;
  submitted: number;
  in_progress: number;
  resolved: number;
  rejected: number;
  cancelled: number;
  urgent: number;
}

export function statusTotals(rows: MaintRequest[]): StatusCounts {
  const c = { total: rows.length, submitted: 0, in_progress: 0, resolved: 0, rejected: 0, cancelled: 0, urgent: 0 };
  for (const r of rows) {
    c[r.status] += 1;
    if (r.priority === "urgent") c.urgent += 1;
  }
  return c;
}

export function maintByBlock(rows: MaintRequest[]) {
  const blocks = [...new Set(rows.map((r) => r.block))].sort((a, b) => (a === HOSTEL_WIDE ? 1 : b === HOSTEL_WIDE ? -1 : a.localeCompare(b)));
  return blocks.map((block) => ({ block, ...statusTotals(rows.filter((r) => r.block === block)) }));
}

export const categoryCounts = (rows: MaintRequest[]) =>
  MAINT_CATEGORIES.map((category) => ({ category, count: rows.filter((r) => r.category === category).length }));

/** Requests created per calendar month, for the last `months` months (oldest first). */
export function monthlyCounts(rows: MaintRequest[], months = 6, now: Date = new Date()) {
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1);
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    return {
      label: d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" }),
      count: rows.filter((r) => {
        const c = new Date(r.createdAt);
        return `${c.getFullYear()}-${c.getMonth()}` === key;
      }).length,
    };
  });
}

export const isOpenStatus = (s: MaintStatus) => OPEN_STATUSES.includes(s);
