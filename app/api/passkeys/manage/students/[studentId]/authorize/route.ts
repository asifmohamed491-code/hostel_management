// app/api/passkeys/manage/students/[studentId]/authorize/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk, readJsonBody } from "@/lib/passkey/http";
import { parseObjectId, parseWith, authorizeBodySchema } from "@/lib/passkey/validation";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";
type Params = { params: Promise<{ studentId: string }> };

// Warden only: authorize ONE student to register a passkey (15 minutes, single use). The Warden
// must confirm that they checked the student's college ID.
export async function POST(request: NextRequest, { params }: Params) {
  return runPasskeyRoute(request, { roles: ["warden"], mutating: true, limit: LIMITS.wardenActions }, async ({ actor, ctx }) => {
    const studentId = parseObjectId((await params).studentId);
    const body = parseWith(authorizeBodySchema, (await readJsonBody(request)) ?? {});
    const authorization = await service.authorizeRegistration({
      studentId,
      actorId: actor.id,
      purpose: body.purpose,
      idVerified: body.idVerified,
      note: body.note,
      ctx,
    });
    return jsonOk({ authorization }, 201);
  });
}
