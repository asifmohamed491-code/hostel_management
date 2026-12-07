// super-admin-reports.ts
// Generate Report — shared (client + server) definitions.
// Static CONFIGURATION (the five report categories and the filters each one
// shows) plus the Phase 2 response types of GET /api/super-admin/reports.
// This file holds no statistics or sample records: filter option lists and
// all report data come from MongoDB through that API.

export type ReportCategoryId =
  | "attendance"
  | "students"
  | "hostel-rooms"
  | "wardens"
  | "overall";

export type ReportFilterKey =
  | "dateFrom"
  | "dateTo"
  | "block"
  | "department"
  | "year"
  | "status";

export interface ReportCategory {
  id: ReportCategoryId;
  title: string;
  description: string;
  /** Icon key resolved inside the page component. */
  icon: "attendance" | "students" | "rooms" | "wardens" | "overall";
  filters: ReportFilterKey[];
}

export const REPORT_CATEGORIES: ReportCategory[] = [
  {
    id: "attendance",
    title: "Attendance Report",
    description: "Student attendance for a chosen period, by hostel block.",
    icon: "attendance",
    filters: ["dateFrom", "dateTo", "block", "status"],
  },
  {
    id: "students",
    title: "Student Report",
    description: "Registered students with room allocation and attendance.",
    icon: "students",
    filters: ["department", "year", "block", "status"],
  },
  {
    id: "hostel-rooms",
    title: "Hostel & Room Report",
    description: "Hostel blocks, room capacity and occupancy.",
    icon: "rooms",
    filters: ["block", "status"],
  },
  {
    id: "wardens",
    title: "Warden Report",
    description: "Wardens, their assigned blocks and account status.",
    icon: "wardens",
    filters: ["block", "status"],
  },
  {
    id: "overall",
    title: "Overall Summary Report",
    description: "One combined summary across students, rooms, wardens and attendance.",
    icon: "overall",
    filters: ["dateFrom", "dateTo"],
  },
];

export const FILTER_LABELS: Record<ReportFilterKey, string> = {
  dateFrom: "From Date",
  dateTo: "To Date",
  block: "Hostel Block",
  department: "Department",
  year: "Academic Year",
  status: "Status",
};

export type ReportFilterValues = Record<ReportFilterKey, string>;

export const DEFAULT_REPORT_FILTERS: ReportFilterValues = {
  dateFrom: "",
  dateTo: "",
  block: "all",
  department: "all",
  year: "all",
  status: "all",
};

// ---------------------------------------------------------------------------
// Phase 2 — shared (client + server) types for the report API.
// GET /api/super-admin/reports?type=<report>&... returns a ReportResponse;
// GET /api/super-admin/reports?type=options returns ReportOptions.
// Values are display-ready strings so later phases (PDF / Excel / CSV / Print)
// can render exactly what the preview shows.
// ---------------------------------------------------------------------------

export const REPORT_PAGE_SIZE = 10;

export interface SelectOption {
  value: string;
  label: string;
}

/** Status filter options per report (values are what the API accepts). */
export const STATUS_OPTIONS: Partial<Record<ReportCategoryId, SelectOption[]>> = {
  attendance: [
    { value: "all", label: "All" },
    { value: "present", label: "Present" },
    { value: "late", label: "Late" },
    { value: "absent", label: "Absent" },
  ],
  students: [
    { value: "all", label: "All" },
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
  ],
  "hostel-rooms": [
    { value: "all", label: "All" },
    { value: "available", label: "Available" },
    { value: "partial", label: "Partially Occupied" },
    { value: "full", label: "Full" },
  ],
  wardens: [
    { value: "all", label: "All" },
    { value: "active", label: "Active" },
    { value: "inactive", label: "Inactive" },
  ],
};

export interface ReportOptions {
  blocks: string[];
  departments: string[];
  years: string[];
}

export interface ReportColumn {
  key: string;
  label: string;
  align?: "left" | "right";
  /** "status" cells are rendered as a coloured badge. */
  kind?: "text" | "status";
  /** How a cell's display string should be typed in exports ("85%" -> 0.85, "02 Jan 2026" -> a date). */
  format?: "percent" | "date";
}

export type ReportCell = string | number | null;

export interface ReportSummaryItem {
  id: string;
  label: string;
  value: string;
  caption?: string;
  /** Optional heading used to group items (Overall Summary). */
  group?: string;
}

export interface ReportTable {
  title?: string;
  columns: ReportColumn[];
  rows: Record<string, ReportCell>[];
}

export interface ReportResponse {
  type: ReportCategoryId;
  title: string;
  generatedAt: string;
  appliedFilters: { label: string; value: string }[];
  summary: ReportSummaryItem[];
  table: ReportTable | null;
  pagination: { total: number; page: number; limit: number; totalPages: number };
  notes: string[];
  /** true when there are no underlying records at all for the chosen filters. */
  isEmpty: boolean;
}
