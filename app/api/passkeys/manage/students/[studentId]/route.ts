// app/api/passkeys/manage/students/[studentId]/route.ts
import { NextRequest } from "next/server";
import { runPasskeyRoute, LIMITS } from "@/lib/passkey/route";
import { jsonOk } from "@/lib/passkey/http";
import { parseObjectId } from "@/lib/passkey/validation";
import * as service from "@/lib/passkey/service";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ studentId: string }> };

// Warden / Super Admin (read-only): one student's credentials, open authorization and history.
export async function GET(request: NextRequest, { params }: Params) {
  return runPasskeyRoute(request, { roles: ["warden", "super_admin"], mutating: false, limit: LIMITS.read }, async () => {
    const studentId = parseObjectId((await params).studentId);
    return jsonOk(await service.getStudentPasskeyDetail(studentId));
  });
}
