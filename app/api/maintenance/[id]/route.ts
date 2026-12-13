// GET one request (any Warden, any block).
import { NextRequest } from "next/server";

import { MaintError, maintFailure, maintResponse, requestRef, requireRole, toRequest } from "@/lib/maintenance-server";
import { MaintenanceRequest } from "@/models/MaintenanceRequest";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await requireRole(request, "warden");
    const doc = await MaintenanceRequest.findOne({ requestId: requestRef((await context.params).id) }).lean();
    if (!doc) throw new MaintError("Request not found.", 404);
    return maintResponse({ request: toRequest(doc) });
  } catch (error) {
    return maintFailure(error);
  }
}
