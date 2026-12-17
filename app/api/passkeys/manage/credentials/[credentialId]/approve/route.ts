// app/api/passkeys/manage/credentials/[credentialId]/approve/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk } from "@/lib/passkey/http";
import { parseObjectId } from "@/lib/passkey/validation";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ credentialId: string }> };

// Warden only: approve a pending credential. Approval state is never taken from the client.
export async function POST(request: NextRequest, { params }: Params) {
  return runPasskeyRoute(request, { roles: ["warden"], mutating: true, limit: LIMITS.wardenActions }, async ({ actor, ctx }) => {
    const credentialId = parseObjectId((await params).credentialId);
    await service.approveCredential({ credentialId, actorId: actor.id, ctx });
    return jsonOk({ ok: true });
  });
}
