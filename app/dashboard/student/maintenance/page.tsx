import type { Metadata } from "next";
import { StudentMaintenance } from "@/components/dashboard/content/maintenance/StudentMaintenance";

export const metadata: Metadata = {
  title: "Maintenance Request | OASYS Hostel Management",
};

// ?new=1 opens the New Request form (used by the dashboard card and quick action).
export default async function StudentMaintenancePage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { new: openNew } = await searchParams;
  return <StudentMaintenance openNew={openNew === "1"} />;
}
