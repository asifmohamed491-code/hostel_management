// app/api/passkeys/manage/students/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk } from "@/lib/passkey/http";
import { parseWith, overviewQuerySchema } from "@/lib/passkey/validation";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";

// Warden / Super Admin (read-only): students with their passkey status.
export async function GET(request: NextRequest) {
  return runPasskeyRoute(request, { roles: ["warden", "super_admin"], mutating: false, limit: LIMITS.read }, async ({ actor }) => {
    const query = parseWith(overviewQuerySchema, Object.fromEntries(request.nextUrl.searchParams));
    const overview = await service.listPasskeyOverview(query);
    return jsonOk({
      ...overview,
      availability: service.getPasskeyAvailability(actor.role),
    });
  });
}
