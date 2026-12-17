// app/api/passkeys/manage/students/[studentId]/cancel-authorization/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk } from "@/lib/passkey/http";
import { parseObjectId } from "@/lib/passkey/validation";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ studentId: string }> };

// Warden only: withdraw an open registration authorization.
export async function POST(request: NextRequest, { params }: Params) {
  return runPasskeyRoute(request, { roles: ["warden"], mutating: true, limit: LIMITS.wardenActions }, async ({ actor, ctx }) => {
    const studentId = parseObjectId((await params).studentId);
    await service.cancelAuthorization({ studentId, actorId: actor.id, ctx });
    return jsonOk({ ok: true });
  });
}
