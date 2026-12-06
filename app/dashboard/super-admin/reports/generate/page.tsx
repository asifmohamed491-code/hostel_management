import type { Metadata } from "next";
import { SuperAdminGenerateReport } from "@/components/dashboard/content/super-admin/reports/SuperAdminGenerateReport";

export const metadata: Metadata = {
  title: "Generate Report | OASYS Hostel Management",
};

// Route: /dashboard/super-admin/reports/generate
// Target of the Super Admin dashboard's "Generate Report" Quick Action.
// A real App Router page under app/dashboard/, so DashboardLayout (Sidebar,
// Topbar, background) and middleware.ts (Super Admin only) apply
// automatically.
//
// Phase 1: frontend UI only — no API calls yet.
export default function GenerateReportPage() {
  return <SuperAdminGenerateReport />;
}
