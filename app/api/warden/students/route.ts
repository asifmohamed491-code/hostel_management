// GET /api/warden/students — the Warden "All Students" directory. Same query
// and response as the Super Admin student report (lib/students-server.ts).
import { NextRequest } from "next/server";

import { requireStaff } from "@/lib/require-role";
import { studentListResponse } from "@/lib/students-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = requireStaff(request);
  if (denied) return denied;
  return studentListResponse(request);
}
