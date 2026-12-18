import type { Metadata } from "next";
import { NotificationDetail } from "@/components/dashboard/notifications/NotificationDetail";

export const metadata: Metadata = {
  title: "Notification | OASYS Hostel Management",
};

// Route: /dashboard/notifications/:id — the full message of one notification.
export default async function NotificationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <NotificationDetail id={id} />;
}
