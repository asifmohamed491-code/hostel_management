// app/api/passkeys/manage/students/[studentId]/replace/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk, readJsonBody } from "@/lib/passkey/http";
import { parseObjectId, parseWith, replaceBodySchema } from "@/lib/passkey/validation";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ studentId: string }> };

// Warden only: device replacement. Revokes the student's current passkey and opens a new
// single-use authorization in one action.
export async function POST(request: NextRequest, { params }: Params) {
  return runPasskeyRoute(request, { roles: ["warden"], mutating: true, limit: LIMITS.wardenActions }, async ({ actor, ctx }) => {
    const studentId = parseObjectId((await params).studentId);
    const body = parseWith(replaceBodySchema, await readJsonBody(request));
    const authorization = await service.authorizeReplacement({
      studentId,
      actorId: actor.id,
      reason: body.reason,
      idVerified: body.idVerified,
      note: body.note,
      ctx,
    });
    return jsonOk({ authorization }, 201);
  });
}
