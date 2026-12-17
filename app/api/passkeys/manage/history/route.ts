// app/api/passkeys/manage/history/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk } from "@/lib/passkey/http";
import { parseWith, historyQuerySchema } from "@/lib/passkey/validation";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";

// Warden / Super Admin (read-only): registration / revocation / attendance history.
export async function GET(request: NextRequest) {
  return runPasskeyRoute(request, { roles: ["warden", "super_admin"], mutating: false, limit: LIMITS.read }, async () => {
    const query = parseWith(historyQuerySchema, Object.fromEntries(request.nextUrl.searchParams));
    return jsonOk(await service.listPasskeyHistory(query));
  });
}
