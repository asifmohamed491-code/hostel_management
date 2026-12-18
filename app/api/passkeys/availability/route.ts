// app/api/passkeys/availability/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk } from "@/lib/passkey/http";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";

// Authenticated read: tells the UI whether WebAuthn is configured on the server
// and which enforcement / backup policy is active without exposing raw env values.
export async function GET(request: NextRequest) {
  return runPasskeyRoute(
    request,
    { roles: ["student", "warden", "super_admin"], mutating: false, limit: LIMITS.read },
    async ({ actor }) => {
      return jsonOk(service.getPasskeyAvailability(actor.role));
    }
  );
}
