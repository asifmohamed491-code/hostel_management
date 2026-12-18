// lib/passkey/http.ts
//
// Response helpers and request checks shared by every passkey route.
//   • Every response - success or error - carries Cache-Control: no-store (the PWA service worker
//     and any proxy must never cache passkey data).
//   • Errors use the app's existing { message } shape plus a stable `code`.
import { NextResponse, type NextRequest } from "next/server";
import { getAuthPayload } from "@/lib/auth";
import { PasskeyConfigError, configErrorMessageForRole, getWebAuthnConfig } from "@/lib/passkey/config";
import { PasskeyServiceError, type PasskeyErrorCode } from "@/lib/passkey/errors";
import type { UserRole } from "@/models/User";

const BASE_HEADERS = { "Cache-Control": "no-store" } as const;
const MAX_BODY_BYTES = 32 * 1024;

export function jsonOk(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: BASE_HEADERS });
}

export function jsonError(status: number, code: PasskeyErrorCode, message: string, headers: Record<string, string> = {}): NextResponse {
  return NextResponse.json({ message, code }, { status, headers: { ...BASE_HEADERS, ...headers } });
}

export function errorResponse(error: unknown, role?: UserRole): NextResponse {
  if (error instanceof PasskeyServiceError) {
    return jsonError(error.status, error.code, error.message);
  }
  if (error instanceof PasskeyConfigError) {
    console.error("Passkey configuration error:", error.message);
    return jsonError(503, "PASSKEY_NOT_CONFIGURED", configErrorMessageForRole(role));
  }
  console.error("Unexpected passkey API error:", error);
  return NextResponse.json({ message: "Something went wrong. Please try again." }, { status: 500, headers: BASE_HEADERS });
}

/**
 * CSRF defence in depth (the auth cookie is already SameSite=Lax): every state-changing request
 * must carry an Origin header that is one of the configured WebAuthn origins. Browsers always send
 * Origin on cross-origin and same-origin fetch() POSTs, so a missing header is refused too.
 */
export function checkSameOrigin(request: NextRequest): NextResponse | null {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return null;

  const origin = request.headers.get("origin");
  if (!origin) return jsonError(403, "ORIGIN_REQUIRED", "Request origin is missing.");

  let allowed: string[];
  try {
    allowed = getWebAuthnConfig().origins;
  } catch (error) {
    return errorResponse(error, getAuthPayload(request)?.role);
  }
  if (!allowed.includes(origin)) return jsonError(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed.");
  return null;
}

/** Reads a JSON body with a hard size cap. Returns null for an empty body. */
export async function readJsonBody(request: NextRequest): Promise<unknown> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) {
    throw new PasskeyServiceError("PAYLOAD_TOO_LARGE", 413, "Request is too large.");
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new PasskeyServiceError("PAYLOAD_TOO_LARGE", 413, "Request is too large.");
  }
  if (!text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new PasskeyServiceError("INVALID_REQUEST", 400, "Request body must be valid JSON.");
  }
}
