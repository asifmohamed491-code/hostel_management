// super-admin-reports.ts
// Generate Report — Phase 1 (frontend UI only).
// Static CONFIGURATION for the Generate Report page: the five report
// categories and which filter controls each one shows. This file holds no
// statistics or sample records. Filter option lists (blocks, departments,
// years ...) and the report data itself are loaded from MongoDB in Phase 2+.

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
