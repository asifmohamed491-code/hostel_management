// app/api/passkeys/register/verify/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk, readJsonBody } from "@/lib/passkey/http";
import { parseWith, registerVerifyBodySchema } from "@/lib/passkey/validation";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";

// Student: finish the registration. The credential is stored as "pending_approval"; it can not be
// used for attendance until a Warden approves it.
export async function POST(request: NextRequest) {
  return runPasskeyRoute(request, { roles: ["student"], mutating: true, limit: LIMITS.registrationVerify }, async ({ actor, ctx }) => {
    const body = parseWith(registerVerifyBodySchema, await readJsonBody(request));
    const credential = await service.finishRegistration({
      studentId: actor.id,
      challengeId: body.challengeId,
      response: body.response as never,
      ctx,
    });
    return jsonOk({ credential }, 201);
  });
}
