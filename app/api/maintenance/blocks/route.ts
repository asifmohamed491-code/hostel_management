// GET /api/maintenance/blocks — hostel blocks a Warden can pick for a new request.
import { NextRequest } from "next/server";

import { listBlockNames } from "@/lib/hostel-block-data";
import { maintFailure, maintResponse, requireRole } from "@/lib/maintenance-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireRole(request, "warden");
    return maintResponse({ blocks: await listBlockNames() });
  } catch (error) {
    return maintFailure(error);
  }
}
