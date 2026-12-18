import type { Metadata } from "next";
import { SuperAdminRoomDirectory } from "@/components/dashboard/content/super-admin/SuperAdminRoomDirectory";

export const metadata: Metadata = {
  title: "All Rooms | OASYS Hostel Management",
};

// Route: /dashboard/warden/rooms (sidebar -> Rooms -> All Rooms). The same
// directory the Super Admin uses, read-only for the Warden.
export default function WardenRoomsPage() {
  return <SuperAdminRoomDirectory scope="warden" />;
}
