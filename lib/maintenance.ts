// Shared Maintenance Request data shape and rules for the Student and Warden pages.
// One global request list: every Warden sees and manages every request; a Student
// sees only the requests they created.
export const MAINT_CATEGORIES = [
  "Electrical",
  "Plumbing",
  "Furniture",
  "Cleaning",
  "Internet / Network",
  "Bathroom",
  "Room Maintenance",
  "Other",
] as const;
export type MaintCategory = (typeof MAINT_CATEGORIES)[number];

export type MaintPriority = "normal" | "urgent";
export type MaintStatus = "submitted" | "in_progress" | "resolved" | "rejected" | "cancelled";

export const STATUS_LABEL: Record<MaintStatus, string> = {
  submitted: "Submitted",
  in_progress: "In Progress",
  resolved: "Resolved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export const OPEN_STATUSES: MaintStatus[] = ["submitted", "in_progress"];
export const FINAL_STATUSES: MaintStatus[] = ["resolved", "rejected", "cancelled"];
export const isOpen = (s: MaintStatus) => OPEN_STATUSES.includes(s);

export const HOSTEL_WIDE = "Hostel-wide";
/** Phase 1 placeholder list; Phase 2 loads the real hostel blocks. */
export const PREVIEW_BLOCKS = ["Block A", "Block B", "Block C"];

export interface HistoryEntry {
  status: MaintStatus;
  at: string;
  by: string;
  note?: string;
}

export interface MaintRequest {
  id: string;
  title: string;
  category: MaintCategory;
  description: string;
  priority: MaintPriority;
  status: MaintStatus;
  /** A block name or "Hostel-wide". */
  block: string;
  room: string | null;
  createdBy: { kind: "student" | "warden"; id: string; name: string; registerNumber: string | null };
  createdAt: string;
  updatedAt: string;
  /** When it reached a final status. */
  completedAt: string | null;
  remarks: string | null;
  rejectionReason: string | null;
  resolutionNote: string | null;
  history: HistoryEntry[];
  /** True for the Phase 1 preview rows. */
  isSample?: boolean;
}

/** Allowed status moves; nothing leaves a final status. */
export const TRANSITIONS: Record<MaintStatus, MaintStatus[]> = {
  submitted: ["in_progress", "rejected", "cancelled"],
  in_progress: ["resolved", "rejected"],
  resolved: [],
  rejected: [],
  cancelled: [],
};

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
export const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export const requesterName = (r: MaintRequest) => r.createdBy.name;
export const locationLabel = (r: MaintRequest) => (r.room ? `${r.block}, ${r.room}` : r.block);

// ---------------------------------------------------------------------------
// TEMPORARY SAMPLE DATA (Phase 1): invented students, rooms and requests.
// ---------------------------------------------------------------------------
type Seed = [number, string, MaintCategory, string, MaintPriority, MaintStatus, string, string | null, "s1" | "s2" | "s3" | "s4" | "w", string?, string?];

const PEOPLE = {
  s1: { kind: "student", id: "sample-s1", name: "Sample Student One", registerNumber: "SAMPLE001" },
  s2: { kind: "student", id: "sample-s2", name: "Sample Student Two", registerNumber: "SAMPLE002" },
  s3: { kind: "student", id: "sample-s3", name: "Sample Student Three", registerNumber: "SAMPLE003" },
  s4: { kind: "student", id: "sample-s4", name: "Sample Student Four", registerNumber: "SAMPLE004" },
  w: { kind: "warden", id: "sample-w", name: "Sample Warden", registerNumber: null },
} as const;

// [days ago, title, category, description, priority, status, block, room, who, note, extra]
const SEEDS: Seed[] = [
  [1, "Ceiling fan not working", "Electrical", "The ceiling fan in the room stopped working yesterday evening and makes a humming noise.", "normal", "submitted", "Block A", "A-101", "s1"],
  [2, "Water leaking from tap", "Plumbing", "The bathroom tap keeps dripping even when closed and the floor stays wet.", "urgent", "submitted", "Block B", "B-201", "s2"],
  [3, "Broken study chair", "Furniture", "One leg of the study chair is loose and the chair is unsafe to sit on.", "normal", "in_progress", "Block A", "A-114", "s3", "Carpenter booked for tomorrow."],
  [2, "Wi-Fi not reachable in corridor", "Internet / Network", "There is no Wi-Fi signal near the second floor corridor since Monday.", "normal", "in_progress", "Block C", "C-210", "s4", "Network team has been informed."],
  [4, "Corridor light repair", "Electrical", "Two tube lights in the first floor corridor are not working.", "normal", "submitted", "Block A", null, "w"],
  [2, "Water tank cleaning", "Cleaning", "Quarterly cleaning of the overhead water tank for the whole block.", "urgent", "in_progress", "Block B", null, "w", "Scheduled with the cleaning contractor."],
  [1, "Hostel-wide pest control", "Cleaning", "Pest control spraying for all blocks during the weekend.", "normal", "submitted", "Hostel-wide", null, "w"],
  [8, "Bathroom door lock broken", "Bathroom", "The bathroom door lock does not catch, so the door cannot be locked.", "normal", "resolved", "Block A", "A-101", "s1", "Lock replaced.", "Replaced the lock and tested it."],
  [10, "Window glass cracked", "Room Maintenance", "The glass of the room window has a long crack.", "urgent", "resolved", "Block C", "C-105", "s4", "Glass pane fitted.", "New glass pane fitted."],
  [6, "Request for room repainting", "Room Maintenance", "Please repaint the room walls.", "normal", "rejected", "Block B", "B-201", "s2", "Repainting is done only during vacations.", "Repainting is scheduled only during vacations."],
  [5, "Duplicate request: fan repair", "Electrical", "Same issue as my earlier request.", "normal", "cancelled", "Block B", "B-114", "s3"],
  [14, "Common room table damaged", "Furniture", "The table in the common room has a broken corner.", "normal", "resolved", "Block C", null, "w", "Table repaired.", "Corner repaired by the carpenter."],
];

export function sampleRequests(): MaintRequest[] {
  const day = 86_400_000;
  const now = Date.now();
  const at = (ago: number, extraHours = 0) => new Date(now - ago * day + extraHours * 3_600_000).toISOString();

  return SEEDS.map(([ago, title, category, description, priority, status, block, room, who, remarks, extra], i) => {
    const createdAt = at(ago);
    const person = PEOPLE[who];
    const history: HistoryEntry[] = [{ status: "submitted", at: createdAt, by: person.name }];
    const step = (s: MaintStatus, hours: number, note?: string) =>
      history.push({ status: s, at: at(ago, hours), by: "Sample Warden", ...(note ? { note } : {}) });
    if (status === "in_progress") step("in_progress", 5, remarks ?? undefined);
    if (status === "resolved") { step("in_progress", 4); step("resolved", 20, extra); }
    if (status === "rejected") step("rejected", 6, extra);
    if (status === "cancelled") history.push({ status: "cancelled", at: at(ago, 2), by: person.name });
    const last = history[history.length - 1]!;
    return {
      id: `MR-${1001 + i}`,
      title, category, description, priority, status, block, room,
      createdBy: { ...person },
      createdAt,
      updatedAt: last.at,
      completedAt: FINAL_STATUSES.includes(status) ? last.at : null,
      remarks: remarks ?? null,
      rejectionReason: status === "rejected" ? extra ?? null : null,
      resolutionNote: status === "resolved" ? extra ?? null : null,
      history,
      isSample: true,
    };
  });
}
