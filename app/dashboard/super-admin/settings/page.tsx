import type { Metadata } from "next";
import { SuperAdminSettings } from "@/components/dashboard/content/super-admin/SuperAdminSettings";

export const metadata: Metadata = {
  title: "Settings | OASYS Hostel Management",
};

// Route: /dashboard/super-admin/settings (sidebar -> "Settings"). Protected by
// middleware.ts like every Super Admin page.
export default function SettingsPage() {
  return <SuperAdminSettings />;
}
