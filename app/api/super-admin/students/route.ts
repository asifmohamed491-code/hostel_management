// app/api/super-admin/students/route.ts
//
// GET /api/super-admin/students — the data behind the Super Admin
// "View Student Report" page: one page of students (search + filters applied
// in MongoDB) with real attendance numbers, plus the unfiltered summary
// counts and the filter options. Super Admin only (401 anonymous, 403 other
// roles), checked on the server. Read-only: it never writes anything and
// never returns passwords or any authentication data.
//
// Query params (all optional, validated): query, department, year, block,
// allocation (all|allocated|unallocated), status (all|active|inactive),
// page, limit (1–50).
import { NextRequest } from "next/server";

import { requireSuperAdmin } from "@/lib/require-super-admin";
import { studentListResponse } from "@/lib/students-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = requireSuperAdmin(request);
  if (denied) return denied;
  return studentListResponse(request);
}
