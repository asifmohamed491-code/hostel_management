import type { Metadata } from "next";
import { SuperAdminWardenReport } from "@/components/dashboard/content/super-admin/SuperAdminWardenReport";

export const metadata: Metadata = {
  title: "Warden Report | OASYS Hostel Management",
};

// Route: /dashboard/super-admin/reports/wardens
// The URL of the sidebar's "Warden Report" item (lib/dashboard-nav.ts). Being a
// real page under app/dashboard/, DashboardLayout (Sidebar, Topbar, background)
// and middleware.ts (Super Admin only) apply automatically. The page loads its
// data from GET /api/super-admin/warden-report.
export default function WardenReportPage() {
  return <SuperAdminWardenReport />;
}
