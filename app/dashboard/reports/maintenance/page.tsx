import type { Metadata } from "next";
import { MaintenanceReport } from "@/components/dashboard/content/reports/MaintenanceReport";

export const metadata: Metadata = {
  title: "Maintenance Report | OASYS Hostel Management",
};

// Phase 1: analytics over preview data only (not the real maintenance requests).
export default function MaintenanceReportPage() {
  return <MaintenanceReport />;
}
