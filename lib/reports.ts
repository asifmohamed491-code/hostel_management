// Shared types and small helpers for the Warden Occupancy and Maintenance reports
// (used by the API routes and by the pages).
import type { MaintRequest } from "@/lib/maintenance";

export const safePct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
export const fmtPct = (n: number) => `${n.toFixed(1)}%`;

export type OccupancyStatus = "full" | "partial" | "vacant";
export const OCCUPANCY_LABEL: Record<OccupancyStatus, string> = {
  full: "Fully Occupied",
  partial: "Partially Occupied",
  vacant: "Vacant",
};

export interface OccupancyTotals {
  blocks: number;
  rooms: number;
  capacity: number;
  occupied: number;
  available: number;
  pct: number;
}

export interface OccupancyBlock {
  name: string;
  rooms: number;
  capacity: number;
  occupied: number;
  available: number;
  pct: number;
}

export interface OccupancyRoom {
  id: string;
  roomNumber: string;
  block: string;
  /** 0 = ground floor; null when the room has no floor recorded. */
  floor: number | null;
  capacity: number;
  occupied: number;
  available: number;
  status: OccupancyStatus;
}

export interface OccupancyReportResponse {
  /** Rooms that match the filters. */
  summary: OccupancyTotals;
  /** The whole hostel, ignoring the filters. */
  overall: OccupancyTotals;
  filtersActive: boolean;
  blocks: OccupancyBlock[];
  blockFloors: (OccupancyBlock & { block: string; floor: number | null })[];
  statuses: Record<OccupancyStatus, number>;
  rooms: OccupancyRoom[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  truncated: boolean;
  options: { blocks: string[]; floors: number[]; hasUnsetFloor: boolean };
  dataQuality: { overCapacityStudents: number; studentsWithoutRoomRecord: number };
  generatedAt: string;
}

export interface MaintBlockRow {
  block: string;
  total: number;
  submitted: number;
  in_progress: number;
  resolved: number;
  rejected: number;
  cancelled: number;
}

export interface MaintReportSummary {
  total: number;
  /** Submitted + In Progress, as everywhere else in the application. */
  open: number;
  submitted: number;
  in_progress: number;
  resolved: number;
  rejected: number;
  cancelled: number;
  urgent: number;
}

export interface MaintenanceReportResponse {
  summary: MaintReportSummary;
  /** Per block, with every filter except the block filter, so all blocks stay selectable. */
  blocks: MaintBlockRow[];
  blockTotals: Omit<MaintBlockRow, "block">;
  categories: { category: string; count: number }[];
  /** Requests whose category is not one of the supported values (legacy data). */
  uncategorised: number;
  priorities: { normal: number; urgent: number };
  /** "YYYY-MM" in hostel time (Asia/Kolkata), oldest first, zero months included. */
  monthly: { month: string; count: number }[];
  requests: MaintRequest[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  truncated: boolean;
  options: { blocks: string[] };
  period: { from: string; to: string };
  generatedAt: string;
}

export const NOT_SPECIFIED = "Not specified";
