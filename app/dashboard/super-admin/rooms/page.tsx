import type { Metadata } from "next";
import { SuperAdminRoomDirectory } from "@/components/dashboard/content/super-admin/SuperAdminRoomDirectory";

export const metadata: Metadata = {
  title: "Rooms | OASYS Hostel Management",
};

// Route: /dashboard/super-admin/rooms (sidebar -> "Rooms"). DashboardLayout
// and middleware.ts (Super Admin only) apply as for every dashboard page.
export default function RoomsPage() {
  return <SuperAdminRoomDirectory />;
}
