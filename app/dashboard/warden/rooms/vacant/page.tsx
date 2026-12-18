import type { Metadata } from "next";
import { WardenVacantRooms } from "@/components/dashboard/content/warden/rooms/WardenVacantRooms";

export const metadata: Metadata = {
  title: "Vacant Rooms | OASYS Hostel Management",
};

export default function WardenVacantRoomsPage() {
  return <WardenVacantRooms />;
}
