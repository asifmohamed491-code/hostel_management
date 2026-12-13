// POST /api/maintenance/:id/start | resolve | reject | remarks (Wardens, any block).
// Each carries the version the Warden saw; the lifecycle is enforced here.
//   start:   Submitted -> In Progress
//   resolve: In Progress -> Resolved   (note = resolution note, required)
//   reject:  Submitted or In Progress -> Rejected (note = reason, required)
//   remarks: any open status, status unchanged (note = remarks, required)
import { NextRequest } from "next/server";

import { MaintError, applyChange, maintFailure, maintResponse, readJson, requestRef, requireRole, toRequest } from "@/lib/maintenance-server";
import { rejectSchema, remarksSchema, resolveSchema, startSchema } from "@/lib/maintenance-validation";
import { MaintenanceRequest } from "@/models/MaintenanceRequest";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string; action: string }> }) {
  try {
    const actor = await requireRole(request, "warden");
    const { id, action } = await context.params;
    const ref = requestRef(id);

    switch (action) {
      case "start": {
        const { version } = await readJson(request, startSchema);
        return maintResponse({ request: toRequest(await applyChange(ref, version, actor, { allowedFrom: ["submitted"], to: "in_progress", action: "status" })) });
      }
      case "resolve": {
        const { version, note } = await readJson(request, resolveSchema);
        return maintResponse({ request: toRequest(await applyChange(ref, version, actor, { allowedFrom: ["in_progress"], to: "resolved", action: "status", set: { resolutionNote: note }, note })) });
      }
      case "reject": {
        const { version, note } = await readJson(request, rejectSchema);
        return maintResponse({ request: toRequest(await applyChange(ref, version, actor, { allowedFrom: ["submitted", "in_progress"], to: "rejected", action: "status", set: { rejectionReason: note }, note })) });
      }
      case "remarks": {
        const { version, note } = await readJson(request, remarksSchema);
        const current = await MaintenanceRequest.findOne({ requestId: ref }).select("status").lean();
        if (!current) throw new MaintError("This request no longer exists.", 404);
        return maintResponse({ request: toRequest(await applyChange(ref, version, actor, { allowedFrom: ["submitted", "in_progress"], to: current.status, action: "remarks", set: { remarks: note }, note })) });
      }
      default:
        throw new MaintError("Unknown action.", 404);
    }
  } catch (error) {
    return maintFailure(error);
  }
}
