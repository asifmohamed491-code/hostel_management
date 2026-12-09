// lib/super-admin-warden-report.ts
//
// Shared (client + server) types, filter definitions and small helpers for the
// Super Admin "Warden Report" page. All warden data comes from MongoDB through
// GET /api/super-admin/warden-report (app/api/super-admin/warden-report/route.ts);
// this file contains no data.
//
// Assignment rule: a warden's block is the block NAME stored in
// User.hostelBlock. A warden is "assigned" when that name matches a hostel
// block that currently exists, and "unassigned" otherwise (no block, blank, or
// a name that no longer matches any block).

export type WardenAssignmentStatus = "assigned" | "unassigned";
export type WardenStatusFilter = "all" | WardenAssignmentStatus;

export interface WardenReportRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  /** The warden's valid hostel block; null when Unassigned. */
  hostelBlock: string | null;
  status: WardenAssignmentStatus;
}

export interface WardenReportSummary {
  total: number;
  assigned: number;
  unassigned: number;
  /** Distinct valid blocks that have at least one warden. */
  blocksCovered: number;
}

export interface WardenReportResponse {
  wardens: WardenReportRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  /** Over ALL wardens — not affected by the search / filters. */
  summary: WardenReportSummary;
  filterOptions: { blocks: string[] };
}

export interface WardenReportFilters {
  query: string;
  block: string; // "all" or a block name
  status: WardenStatusFilter;
}

export const DEFAULT_WARDEN_FILTERS: WardenReportFilters = {
  query: "",
  block: "all",
  status: "all",
};

export const WARDEN_STATUS_OPTIONS: { value: WardenStatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "assigned", label: "Assigned" },
  { value: "unassigned", label: "Unassigned" },
];

export const WARDEN_PAGE_SIZE = 10;


/**
 * Assignment status of a row. The API already returns it as `row.status`
 * (current WardenReportList uses that); this helper is kept so an older copy
 * of WardenReportList.tsx that still imports it keeps working.
 */
export function getWardenStatus(row: Pick<WardenReportRow, "hostelBlock">): WardenAssignmentStatus {
  return row.hostelBlock ? "assigned" : "unassigned";
}

export function wardenFiltersAreActive(f: WardenReportFilters): boolean {
  return f.query.trim() !== "" || f.block !== "all" || f.status !== "all";
}
