// Server helpers for the Warden report APIs. Same approach as lib/maintenance-server.ts:
// the signed-in user comes from the JWT, the role is re-read from the database,
// and a Warden's block is never used to narrow the data.
import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";
import { z } from "zod";

import { getAuthPayload } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { fromKey, toKey } from "@/lib/food-menu";
import { MAINT_CATEGORIES } from "@/lib/maintenance";
import { User } from "@/models/User";

export class ReportError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Any Warden, any block. Students, Super Admins and everyone else are refused. */
export async function requireWarden(request: NextRequest) {
  const payload = getAuthPayload(request);
  if (!payload || !Types.ObjectId.isValid(payload.userId)) throw new ReportError("Not authenticated.", 401);
  await connectToDatabase();
  const user = await User.findById(payload.userId).select("role").lean();
  if (!user) throw new ReportError("Not authenticated.", 401);
  if (user.role !== "warden") throw new ReportError("Only a Warden can view reports.", 403);
}

/** Validates the query string; a bad value is a 400 with a clear message, never a 500. */
export function parseQuery<S extends z.ZodTypeAny>(schema: S, request: NextRequest): z.infer<S> {
  const parsed = schema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) throw new ReportError(parsed.error.issues[0]?.message ?? "Invalid request.", 400);
  return parsed.data;
}

export function reportResponse(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function reportFailure(error: unknown) {
  if (error instanceof ReportError) return reportResponse({ message: error.message }, error.status);
  console.error("Report error:", error);
  return reportResponse({ message: "Something went wrong. Please try again." }, 500);
}

export const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => toKey(fromKey(v)) === v, "Enter a valid date");
const flag = z.enum(["1", "true"]).optional().catch(undefined);

/** Whole-dataset export for the Export buttons (capped). */
export const EXPORT_LIMIT = 5000;

export const occupancyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).catch(1),
  limit: z.coerce.number().int().min(1).max(50).catch(10),
  block: z.string().trim().max(60).optional().catch(undefined),
  floor: z.union([z.literal("none"), z.coerce.number().int().min(0).max(50)]).optional().catch(undefined),
  query: z.string().trim().max(30).catch(""),
  status: z.enum(["full", "partial", "vacant"]).optional().catch(undefined),
  all: flag,
});

export const maintenanceReportQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).catch(1),
  limit: z.coerce.number().int().min(1).max(50).catch(10),
  from: day.optional(),
  to: day.optional(),
  block: z.string().trim().max(60).optional().catch(undefined),
  category: z.enum(MAINT_CATEGORIES as unknown as [string, ...string[]]).optional().catch(undefined),
  priority: z.enum(["normal", "urgent"]).optional().catch(undefined),
  status: z.enum(["submitted", "in_progress", "resolved", "rejected", "cancelled"]).optional().catch(undefined),
  query: z.string().trim().max(60).catch(""),
  all: flag,
});
