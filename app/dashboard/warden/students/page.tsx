import type { Metadata } from "next";
import { SuperAdminStudents } from "@/components/dashboard/content/super-admin/SuperAdminStudents";

export const metadata: Metadata = {
  title: "All Students | OASYS Hostel Management",
};

// Route: /dashboard/warden/students (sidebar -> Students -> All Students).
export default function WardenStudentsPage() {
  return <SuperAdminStudents scope="warden" />;
}
