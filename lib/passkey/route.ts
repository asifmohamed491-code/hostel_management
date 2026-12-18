// lib/passkey/route.ts
//
// The single entry point every passkey route handler goes through. Doing the security steps here,
// in a fixed order, means no route can forget one:
//
//   1. same-origin check (state-changing requests only)
//   2. authentication + role authorization (role re-read from the database)
//   3. rate limiting (per user, plus a high per-IP backstop) - fails closed
//   4. the route's own handler (body/param validation + service call)
//   5. uniform error mapping (no stack traces, no internals)
import type { NextRequest, NextResponse } from "next/server";
import type { UserRole } from "@/models/User";
import { PASSKEY_RATE_LIMITS } from "@/lib/passkey/config";
import { authenticateActor, type PasskeyActor } from "@/lib/passkey/guards";
import { checkSameOrigin, errorResponse, jsonError } from "@/lib/passkey/http";
import { consumeRateLimit, getClientIp } from "@/lib/rate-limit";
import { recordAudit } from "@/lib/passkey/audit";
import type { ActionContext } from "@/lib/passkey/service";

export type RateLimitSpec = { name: string; limit: number; windowMs: number };

export const LIMITS = {
  read: { name: "read", ...PASSKEY_RATE_LIMITS.read },
  wardenActions: { name: "warden", ...PASSKEY_RATE_LIMITS.wardenActions },
  registrationOptions: { name: "reg-options", ...PASSKEY_RATE_LIMITS.registrationOptions },
  registrationVerify: { name: "reg-verify", ...PASSKEY_RATE_LIMITS.registrationVerify },
  attendanceChallenge: { name: "att-options", ...PASSKEY_RATE_LIMITS.attendanceChallenge },
} as const satisfies Record<string, RateLimitSpec>;

export interface PasskeyRouteOptions {
  roles: readonly UserRole[];
  mutating: boolean;
  limit: RateLimitSpec;
}

export interface PasskeyRouteContext {
  actor: PasskeyActor;
  ctx: ActionContext;
}

export async function runPasskeyRoute(
  request: NextRequest,
  options: PasskeyRouteOptions,
  handler: (context: PasskeyRouteContext) => Promise<NextResponse>
): Promise<NextResponse> {
  let actorRole: UserRole | undefined;
  try {
    if (options.mutating) {
      const refused = checkSameOrigin(request);
      if (refused) return refused;
    }

    const actor = await authenticateActor(request, options.roles);
    actorRole = actor.role;
    const ip = getClientIp(request.headers);
    const userAgent = request.headers.get("user-agent")?.slice(0, 400) || undefined;

    const perUser = await consumeRateLimit({
      key: `passkey:${options.limit.name}:u:${actor.id}`,
      limit: options.limit.limit,
      windowMs: options.limit.windowMs,
    });
    const perIp = await consumeRateLimit({
      key: `passkey:ip:${ip}`,
      limit: PASSKEY_RATE_LIMITS.perIpBackstop.limit,
      windowMs: PASSKEY_RATE_LIMITS.perIpBackstop.windowMs,
    });
    if (!perUser.allowed || !perIp.allowed) {
      // Log only the first refusal in a window so an attacker cannot flood the audit log.
      if (perUser.count === perUser.limit + 1) {
        await recordAudit({
          event: "rate_limited",
          actor: actor.id,
          actorRole: actor.role === "super_admin" ? "super_admin" : actor.role,
          student: actor.role === "student" ? actor.id : undefined,
          reason: options.limit.name,
          ip,
          userAgent,
        });
      }
      return jsonError(429, "RATE_LIMITED", "Too many requests. Please wait a moment and try again.", {
        "Retry-After": String(Math.max(perUser.retryAfterSec, perIp.retryAfterSec)),
      });
    }

    return await handler({ actor, ctx: { ip, userAgent } });
  } catch (error) {
    return errorResponse(error, actorRole);
  }
}
