"use client";

// useRoleNavSections.ts
// Single place that resolves "which nav sections for the current user's
// role" (lib/dashboard-nav.ts -> ROLE_NAV_SECTIONS), so every nav
// surface — the desktop Sidebar rail, the mobile slide-in drawer, and
// the mobile bottom nav — reads from the exact same role-based data with
// no duplicated resolution logic.
import { useDashboardRole } from "@/components/dashboard/DashboardRoleContext";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import type { UserRole } from "@/models/User";
import { ROLE_NAV_SECTIONS, type NavSection } from "@/lib/dashboard-nav";

export function useRoleNav(): { sections: NavSection[]; role: UserRole | null } {
  // The role from the server is known on the first render; /api/auth/me only
  // confirms it (and covers a page rendered without the dashboard layout).
  const serverRole = useDashboardRole();
  const { user } = useCurrentUser();
  const role = user?.role ?? serverRole;
  return { sections: role ? ROLE_NAV_SECTIONS[role] : [], role };
}

export function useRoleNavSections(): NavSection[] {
  return useRoleNav().sections;
}
