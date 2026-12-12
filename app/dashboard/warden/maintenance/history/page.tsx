import type { Metadata } from "next";
import { WardenMaintenance } from "@/components/dashboard/content/maintenance/WardenMaintenance";

export const metadata: Metadata = {
  title: "Maintenance History | OASYS Hostel Management",
};

export default function Page() {
  return <WardenMaintenance variant="history" />;
}
