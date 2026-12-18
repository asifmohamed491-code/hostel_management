import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { DashboardLayout } from "@/components/dashboard/DashboardLayout";
import { DashboardRoleProvider } from "@/components/dashboard/DashboardRoleContext";
import { AUTH_COOKIE_NAME, verifyToken } from "@/lib/jwt";

export default async function DashboardRouteLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Same check as middleware.ts; it lets the sidebar render the right role's menu
  // on the server instead of guessing until the user has loaded.
  const token = (await cookies()).get(AUTH_COOKIE_NAME)?.value;
  const role = token ? (verifyToken(token)?.role ?? null) : null;

  return (
    <DashboardRoleProvider role={role}>
      <DashboardLayout>{children}</DashboardLayout>
    </DashboardRoleProvider>
  );
}
