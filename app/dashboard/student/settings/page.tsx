import type { Metadata } from "next";
import { StudentSettings } from "@/components/dashboard/content/student/StudentSettings";

export const metadata: Metadata = {
  title: "Settings | OASYS Hostel Management",
};

// Auth + role protection come from middleware.ts, like every /dashboard/student/* route.
export default function StudentSettingsPage() {
  return <StudentSettings />;
}
