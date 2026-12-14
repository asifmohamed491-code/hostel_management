import type { Metadata } from "next";
import { OccupancyReport } from "@/components/dashboard/content/reports/OccupancyReport";

export const metadata: Metadata = {
  title: "Occupancy Report | OASYS Hostel Management",
};

// Phase 1: preview data only.
export default function OccupancyReportPage() {
  return <OccupancyReport />;
}
