import type { Metadata } from "next";
import { SuperAdminWardenReport } from "@/components/dashboard/content/super-admin/SuperAdminWardenReport";
import { parseWardenPreviewState } from "@/lib/super-admin-warden-report";

export const metadata: Metadata = {
  title: "Warden Report | OASYS Hostel Management",
};

// Route: /dashboard/super-admin/reports/wardens
// This is the URL ALREADY assigned to the sidebar's "Warden Report" item
// (lib/dashboard-nav.ts) — no page existed there until now, so that link was a
// 404. The sidebar is left untouched. Being a real page under app/dashboard/,
// DashboardLayout (Sidebar, Topbar, background) and middleware.ts (Super Admin
// only) apply automatically; the sidebar highlights the item by its href.
//
// Phase 1: frontend UI only — no database or API calls. In development only,
// ?preview=loading | empty | error shows those layouts for review; it is
// ignored in production.
export default async function WardenReportPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string | string[] }>;
}) {
  const { preview } = await searchParams;
  const previewState = process.env.NODE_ENV === "production" ? "data" : parseWardenPreviewState(preview);
  return <SuperAdminWardenReport previewState={previewState} />;
}
