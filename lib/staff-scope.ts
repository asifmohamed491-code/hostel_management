// lib/staff-scope.ts
// Pages shared by the Super Admin and the Warden (rooms, students, settings)
// take a scope that says which API to call and where "Dashboard" links to.
export type StaffScope = "super_admin" | "warden";

export const STAFF_SCOPE = {
  super_admin: { api: "/api/super-admin", home: "/dashboard/super-admin" },
  warden: { api: "/api/warden", home: "/dashboard/warden" },
} as const satisfies Record<StaffScope, { api: string; home: string }>;
