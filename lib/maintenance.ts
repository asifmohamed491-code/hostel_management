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

export interface HistoryEntry {
  /** "created", a status change, or a remarks update. */
  kind: "created" | "status" | "remarks";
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
  createdBy: { kind: "student" | "warden"; name: string; registerNumber: string | null };
  createdAt: string;
  updatedAt: string;
  /** When it reached a final status. */
  completedAt: string | null;
  remarks: string | null;
  rejectionReason: string | null;
  resolutionNote: string | null;
  history: HistoryEntry[];
  /** Changes on every update; sent back with Warden actions so a stale action is refused. */
  version: number;
}

export interface MaintListResponse {
  requests: MaintRequest[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: { total: number; submitted: number; in_progress: number; resolved: number; rejected: number; cancelled: number; urgent: number };
}

export interface StudentMaintResponse {
  requests: MaintRequest[];
  summary: { total: number; submitted: number; in_progress: number; resolved: number; open: number };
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
