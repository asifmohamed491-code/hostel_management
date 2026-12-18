import type { Metadata } from "next";
import { StudentPasskey } from "@/components/dashboard/content/student/StudentPasskey";

export const metadata: Metadata = {
  title: "Passkey & Device Security | OASYS Hostel Management",
};

// Route: /dashboard/student/passkey (sidebar -> Hostel -> Passkey).
// Protected by middleware.ts just like every other /dashboard/student/* route.
export default function StudentPasskeyPage() {
  return <StudentPasskey />;
}
