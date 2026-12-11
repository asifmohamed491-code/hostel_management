import type { Metadata } from "next";
import { StudentMyRoom } from "@/components/dashboard/content/student/StudentMyRoom";

export const metadata: Metadata = {
  title: "My Room | OASYS Hostel Management",
};

// The one My Room route: used by the sidebar item and the "View My Room"
// quick action.
export default async function MyRoomPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const { preview } = await searchParams;
  return <StudentMyRoom preview={preview} />;
}
