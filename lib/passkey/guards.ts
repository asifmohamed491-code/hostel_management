// lib/passkey/guards.ts
//
// Server-side authentication + role authorization for the passkey API.
//
// Unlike the older routes (which trust the role inside the 7-day JWT), these guards re-load the
// user from the database on every request and require the stored role to match the token. A
// student can therefore never act as a Warden by presenting a token, a demoted or deleted account
// stops working immediately, and the role is never taken from anything the client controls.
import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { getAuthPayload } from "@/lib/auth";
import { User, type UserRole } from "@/models/User";
import { PasskeyServiceError } from "@/lib/passkey/errors";
import { isObjectIdString } from "@/lib/passkey/validation";

export interface PasskeyActor {
  id: string;
  role: UserRole;
  fullName: string;
}

export async function authenticateActor(request: NextRequest, allowedRoles: readonly UserRole[]): Promise<PasskeyActor> {
  const payload = getAuthPayload(request);
  if (!payload || !isObjectIdString(payload.userId)) {
    throw new PasskeyServiceError("NOT_AUTHENTICATED", 401, "Not authenticated.");
  }

  await connectToDatabase();
  const user = await User.findById(payload.userId).select("role fullName").lean();
  if (!user || user.role !== payload.role) {
    throw new PasskeyServiceError("NOT_AUTHENTICATED", 401, "Your session is no longer valid. Please log in again.");
  }
  if (!allowedRoles.includes(user.role)) {
    throw new PasskeyServiceError("FORBIDDEN", 403, "You are not allowed to do this.");
  }
  return { id: user._id.toString(), role: user.role, fullName: user.fullName };
}
