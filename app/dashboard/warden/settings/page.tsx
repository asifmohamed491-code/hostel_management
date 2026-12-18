import type { Metadata } from "next";
import { WardenSettings } from "@/components/dashboard/content/warden/WardenSettings";

export const metadata: Metadata = {
  title: "Settings | OASYS Hostel Management",
};

// Route: /dashboard/warden/settings (sidebar -> Settings).
export default function WardenSettingsPage() {
  return <WardenSettings />;
}
