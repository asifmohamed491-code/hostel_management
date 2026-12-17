// app/api/passkeys/manage/credentials/[credentialId]/revoke/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk, readJsonBody } from "@/lib/passkey/http";
import { parseObjectId, parseWith, reasonBodySchema } from "@/lib/passkey/validation";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ credentialId: string }> };

// Warden only: revoke a pending or approved credential (reason required). Takes effect immediately:
// a revoked credential can never authenticate, even for a request already in flight.
export async function POST(request: NextRequest, { params }: Params) {
  return runPasskeyRoute(request, { roles: ["warden"], mutating: true, limit: LIMITS.wardenActions }, async ({ actor, ctx }) => {
    const credentialId = parseObjectId((await params).credentialId);
    const body = parseWith(reasonBodySchema, await readJsonBody(request));
    await service.revokeCredential({ credentialId, actorId: actor.id, reason: body.reason, ctx });
    return jsonOk({ ok: true });
  });
}
