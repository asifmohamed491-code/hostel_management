import type { Metadata } from "next";
import { NotificationsCenter } from "@/components/dashboard/notifications/NotificationsCenter";

export const metadata: Metadata = {
  title: "Notifications | OASYS Hostel Management",
};

// Route: /dashboard/notifications (bell -> "View all notifications"). Open to every role.
export default function NotificationsPage() {
  return <NotificationsCenter />;
}
