"use client";

// DashboardRoleContext.tsx
// The signed-in user's role, read on the server from the auth cookie
// (app/dashboard/layout.tsx). The nav uses it from the very first render, so a
// Student or Super Admin never sees the Warden menu while /api/auth/me loads.
import { createContext, useContext, type ReactNode } from "react";
import type { UserRole } from "@/models/User";

const DashboardRoleContext = createContext<UserRole | null>(null);

export function DashboardRoleProvider({ role, children }: { role: UserRole | null; children: ReactNode }) {
  return <DashboardRoleContext.Provider value={role}>{children}</DashboardRoleContext.Provider>;
}

export function useDashboardRole(): UserRole | null {
  return useContext(DashboardRoleContext);
}
