// POST: a Student cancels their OWN request, only while it is Submitted.
import { NextRequest } from "next/server";

import { applyChange, maintFailure, maintResponse, readJson, requestRef, requireRole, toRequest } from "@/lib/maintenance-server";
import { cancelSchema } from "@/lib/maintenance-validation";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireRole(request, "student");
    const ref = requestRef((await context.params).id);
    const { version } = await readJson(request, cancelSchema);
    const doc = await applyChange(ref, version, actor, { allowedFrom: ["submitted"], to: "cancelled", action: "status", ownedBy: actor.id });
    return maintResponse({ request: toRequest(doc) });
  } catch (error) {
    return maintFailure(error);
  }
}
