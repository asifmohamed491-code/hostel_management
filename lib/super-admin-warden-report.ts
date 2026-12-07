// lib/super-admin-warden-report.ts
//
// Warden Report — PHASE 1 (frontend UI only). Types, filter definitions and
// small helpers for the Warden Report page.
//
// TEMPORARY: PREVIEW_WARDENS below is static, clearly-labelled sample data
// ("Sample Warden 01" ... example.com addresses, 00000 phone numbers) that only
// exists so the table, cards, filters, summary and pagination can be reviewed
// before the database is connected. They are NOT database records. Phase 2
// removes PREVIEW_WARDENS and the preview helpers and loads real wardens from
// MongoDB instead.

export type WardenAssignmentStatus = "assigned" | "unassigned";
export type WardenStatusFilter = "all" | WardenAssignmentStatus;

export interface WardenReportRow {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  /** null = the warden has no hostel block yet (Unassigned). */
  hostelBlock: string | null;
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

export function getWardenStatus(row: Pick<WardenReportRow, "hostelBlock">): WardenAssignmentStatus {
  return row.hostelBlock ? "assigned" : "unassigned";
}

export function wardenFiltersAreActive(f: WardenReportFilters): boolean {
  return f.query.trim() !== "" || f.block !== "all" || f.status !== "all";
}

// ---------------------------------------------------------------------------
// Which state the page shows. "data" is the normal state; the others exist so
// the loading / empty / error layouts can be reviewed. In development only the
// page lets you pick one with ?preview=loading|empty|error (never in
// production). Phase 2 replaces this with the real request state.
// ---------------------------------------------------------------------------
export type WardenPreviewState = "data" | "loading" | "empty" | "error";

export function parseWardenPreviewState(value: string | string[] | undefined): WardenPreviewState {
  const v = Array.isArray(value) ? value[0] : value;
  return v === "loading" || v === "empty" || v === "error" ? v : "data";
}

// ---------------------------------------------------------------------------
// TEMPORARY SAMPLE DATA (see the note at the top of this file).
// ---------------------------------------------------------------------------
const SAMPLE_BLOCKS = ["Sample Block A", "Sample Block B", "Sample Block C", "Sample Block D"];

export const PREVIEW_WARDENS: WardenReportRow[] = Array.from({ length: 23 }, (_, i) => {
  const n = i + 1;
  const nn = String(n).padStart(2, "0");
  return {
    id: `preview-${nn}`,
    fullName: `Sample Warden ${nn}`,
    email: `sample.warden${nn}@example.com`,
    phone: n % 7 === 0 ? null : `+91 00000 000${nn}`,
    hostelBlock: n % 5 === 0 ? null : (SAMPLE_BLOCKS[i % SAMPLE_BLOCKS.length] ?? null),
  };
});

export function previewBlockOptions(rows: WardenReportRow[]): string[] {
  return Array.from(new Set(rows.map((r) => r.hostelBlock).filter((b): b is string => !!b))).sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })
  );
}

/** Client-side filtering of the sample rows, only so the layout can be reviewed. */
export function filterPreviewWardens(rows: WardenReportRow[], f: WardenReportFilters): WardenReportRow[] {
  const q = f.query.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!q || r.fullName.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)) &&
      (f.block === "all" || r.hostelBlock === f.block) &&
      (f.status === "all" || getWardenStatus(r) === f.status)
  );
}
