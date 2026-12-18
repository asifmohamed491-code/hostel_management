// app/api/passkeys/me/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk } from "@/lib/passkey/http";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";

// Student: my own passkey status. Never returns credential identifiers, keys or counters.
export async function GET(request: NextRequest) {
  return runPasskeyRoute(request, { roles: ["student"], mutating: false, limit: LIMITS.read }, async ({ actor }) => {
    const [passkey, availability] = await Promise.all([
      service.getMyPasskeyStatus(actor.id),
      Promise.resolve(service.getPasskeyAvailability(actor.role)),
    ]);
    return jsonOk({ passkey, availability });
  });
}
