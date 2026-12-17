// app/api/passkeys/register/options/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk } from "@/lib/passkey/http";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";

// Student: start a passkey registration. Only works while the Warden's authorization for THIS
// student is open (unexpired, unused). The student id always comes from the session, never the body.
export async function POST(request: NextRequest) {
  return runPasskeyRoute(request, { roles: ["student"], mutating: true, limit: LIMITS.registrationOptions }, async ({ actor, ctx }) => {
    return jsonOk(await service.startRegistration({ studentId: actor.id, ctx }));
  });
}
