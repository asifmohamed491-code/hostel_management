import type { Metadata } from "next";
import { WardenPasskeys } from "@/components/dashboard/content/warden/passkeys/WardenPasskeys";

export const metadata: Metadata = {
  title: "Passkey Management | OASYS Hostel Management",
};

// Route: /dashboard/warden/passkeys (sidebar -> Attendance Management -> Passkeys).
export default function WardenPasskeysPage() {
  return <WardenPasskeys />;
}
