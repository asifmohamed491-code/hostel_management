// Student maintenance APIs. The Student is identified ONLY by the session; their
// name, register number, block and room come from their user record.
//   GET  /api/student/maintenance — the Student's own requests and counts
//   POST /api/student/maintenance — submit a request
import { NextRequest } from "next/server";

import { MaintError, createRequest, maintFailure, maintResponse, readJson, requireRole, toRequest } from "@/lib/maintenance-server";
import { studentCreateSchema } from "@/lib/maintenance-validation";
import { MaintenanceRequest } from "@/models/MaintenanceRequest";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const actor = await requireRole(request, "student");
    const docs = await MaintenanceRequest.find({ createdBy: actor.id }).sort({ createdAt: -1 }).limit(200).lean();
    const count = (s: string) => docs.filter((d) => d.status === s).length;
    return maintResponse({
      requests: docs.map(toRequest),
      summary: { total: docs.length, submitted: count("submitted"), in_progress: count("in_progress"), resolved: count("resolved"), open: count("submitted") + count("in_progress") },
    });
  } catch (error) {
    return maintFailure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await requireRole(request, "student");
    const input = await readJson(request, studentCreateSchema);
    if (!actor.hostelBlock) throw new MaintError("Your profile has no hostel block. Please contact your warden.", 400);

    const { doc, duplicate } = await createRequest(actor, { ...input, block: actor.hostelBlock, room: actor.roomNumber });
    return maintResponse({ request: toRequest(doc) }, duplicate ? 200 : 201);
  } catch (error) {
    return maintFailure(error);
  }
}
