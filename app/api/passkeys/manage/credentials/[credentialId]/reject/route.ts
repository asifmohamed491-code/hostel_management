// app/api/passkeys/manage/credentials/[credentialId]/reject/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk, readJsonBody } from "@/lib/passkey/http";
import { parseObjectId, parseWith, reasonBodySchema } from "@/lib/passkey/validation";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ credentialId: string }> };

// Warden only: reject a pending credential (reason required).
export async function POST(request: NextRequest, { params }: Params) {
  return runPasskeyRoute(request, { roles: ["warden"], mutating: true, limit: LIMITS.wardenActions }, async ({ actor, ctx }) => {
    const credentialId = parseObjectId((await params).credentialId);
    const body = parseWith(reasonBodySchema, await readJsonBody(request));
    await service.rejectCredential({ credentialId, actorId: actor.id, reason: body.reason, ctx });
    return jsonOk({ ok: true });
  });
}
