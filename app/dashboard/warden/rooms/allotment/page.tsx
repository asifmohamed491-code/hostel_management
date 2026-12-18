import type { Metadata } from "next";
import { Suspense } from "react";
import { WardenRoomAllotment } from "@/components/dashboard/content/warden/rooms/WardenRoomAllotment";

export const metadata: Metadata = {
  title: "Room Allotment | OASYS Hostel Management",
};

// Suspense: the page reads ?room= (preselected from Vacant Rooms).
export default function WardenRoomAllotmentPage() {
  return (
    <Suspense>
      <WardenRoomAllotment />
    </Suspense>
  );
}
