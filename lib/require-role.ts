// lib/require-role.ts
// Server-side guard for API routes shared by more than one role. Uses the
// existing JWT cookie helper (lib/auth.ts). Returns the error response to send,
// or null when the caller is signed in with one of the allowed roles.
import { NextRequest, NextResponse } from "next/server";

import { getAuthPayload } from "@/lib/auth";
import type { UserRole } from "@/models/User";

export function requireRoles(request: NextRequest, roles: readonly UserRole[]): NextResponse | null {
  const payload = getAuthPayload(request);
  if (!payload) {
    return NextResponse.json({ message: "Not authenticated." }, { status: 401 });
  }
  if (!roles.includes(payload.role)) {
    return NextResponse.json({ message: "You do not have access to this page." }, { status: 403 });
  }
  return null;
}

/** Wardens run the hostel day to day; the Super Admin can see everything they see. */
export const STAFF_ROLES = ["warden", "super_admin"] as const satisfies readonly UserRole[];
export const requireStaff = (request: NextRequest) => requireRoles(request, STAFF_ROLES);
export const requireWarden = (request: NextRequest) => requireRoles(request, ["warden"]);
