// GET one of the Student's OWN requests. Another Student's id returns 404.
import { NextRequest } from "next/server";

import { MaintError, maintFailure, maintResponse, requestRef, requireRole, toRequest } from "@/lib/maintenance-server";
import { MaintenanceRequest } from "@/models/MaintenanceRequest";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRole(request, "student");
    const ref = requestRef((await context.params).id);
    const doc = await MaintenanceRequest.findOne({ requestId: ref, createdBy: actor.id }).lean();
    if (!doc) throw new MaintError("Request not found.", 404);
    return maintResponse({ request: toRequest(doc) });
  } catch (error) {
    return maintFailure(error);
  }
}
