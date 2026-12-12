import type { Metadata } from "next";
import { WardenNewRequest } from "@/components/dashboard/content/maintenance/WardenNewRequest";

export const metadata: Metadata = {
  title: "New Maintenance Request | OASYS Hostel Management",
};

export default function Page() {
  return <WardenNewRequest />;
}
