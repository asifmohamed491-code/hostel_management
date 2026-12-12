import type { Metadata } from "next";
import { WardenMaintenance } from "@/components/dashboard/content/maintenance/WardenMaintenance";

export const metadata: Metadata = {
  title: "Open Requests | OASYS Hostel Management",
};

export default function Page() {
  return <WardenMaintenance variant="open" />;
}
