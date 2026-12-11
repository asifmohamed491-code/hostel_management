// Server helpers for /api/super-admin/settings. Every handler acts only on the
// signed-in account: the user id comes from the JWT, never from the request.
import { NextRequest, NextResponse } from "next/server";

import { getAuthPayload } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { User } from "@/models/User";

export function fail(message: string, status: number, field?: string) {
  return NextResponse.json({ message, ...(field ? { field } : {}) }, { status });
}

/** The signed-in Super Admin's document, or the error response to return. */
export async function loadSuperAdmin(request: NextRequest, { withPassword = false } = {}) {
  const payload = getAuthPayload(request);
  if (!payload) return { response: fail("Not authenticated.", 401) };
  if (payload.role !== "super_admin") return { response: fail("Super Admin access only.", 403) };

  await connectToDatabase();
  const query = User.findById(payload.userId);
  const user = await (withPassword ? query.select("+password") : query);

  if (!user) return { response: fail("Not authenticated.", 401) };
  // The database role wins over an older token.
  if (user.role !== "super_admin") return { response: fail("Super Admin access only.", 403) };
  return { user };
}

export function serverError(context: string, error: unknown) {
  console.error(`${context}:`, error);
  return fail("Something went wrong. Please try again.", 500);
}
