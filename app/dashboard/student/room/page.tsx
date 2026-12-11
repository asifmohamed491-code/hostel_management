import type { Metadata } from "next";
import { StudentMyRoom } from "@/components/dashboard/content/student/StudentMyRoom";

export const metadata: Metadata = {
  title: "My Room | OASYS Hostel Management",
};

// The one My Room route: used by the sidebar item and the "View My Room"
// quick action.
export default function MyRoomPage() {
  return <StudentMyRoom />;
}
