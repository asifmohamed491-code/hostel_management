// Server helpers for the global rules. Same approach as lib/food-menu-server.ts.
import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";

import { getAuthPayload } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import type { Rule } from "@/lib/rules";
import { HostelRule, type IHostelRule } from "@/models/HostelRule";
import { User } from "@/models/User";

export class RuleError extends Error {
  constructor(message: string, readonly status: number, readonly field?: string) {
    super(message);
  }
}

export const CHANGED = "This rule was changed by someone else. Review the latest version and try again.";
export const DUPLICATE = "A rule with this title already exists in this category.";

/**
 * The signed-in user's id, only if their role in the DATABASE matches.
 * Warden endpoints accept Wardens only; the Student endpoint accepts Students only.
 * Super Admins and the other role get 403. A user's block is never checked.
 */
export async function requireRole(request: NextRequest, role: "warden" | "student") {
  const payload = getAuthPayload(request);
  if (!payload || !Types.ObjectId.isValid(payload.userId)) throw new RuleError("Not authenticated.", 401);
  await connectToDatabase();
  const user = await User.findById(payload.userId).select("role").lean();
  if (!user) throw new RuleError("Not authenticated.", 401);
  if (user.role !== role) {
    throw new RuleError(role === "warden" ? "Only a Warden can manage the rules." : "Students only.", 403);
  }
  await HostelRule.init(); // the unique index must exist before the first write
  return payload.userId;
}

export function ruleId(id: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new RuleError("Invalid rule ID.", 400);
  return id;
}

type Doc = IHostelRule & { _id: Types.ObjectId };

export const toRule = (doc: Doc): Rule => ({
  id: String(doc._id),
  title: doc.title,
  category: doc.category,
  description: doc.description,
  priority: doc.priority,
  status: doc.status,
  effectiveDate: doc.effectiveDate ?? null,
  updatedAt: doc.updatedAt.toISOString(),
  version: doc.version,
});

export function ruleResponse(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function ruleFailure(error: unknown) {
  if (error instanceof RuleError) {
    return ruleResponse({ message: error.message, ...(error.field ? { field: error.field } : {}) }, error.status);
  }
  if ((error as { code?: number }).code === 11000) return ruleResponse({ message: DUPLICATE, field: "title" }, 409);
  console.error("Rules error:", error);
  return ruleResponse({ message: "Something went wrong. Please try again." }, 500);
}

export async function readJson<T>(request: NextRequest, schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { message: string; path: (string | number)[] }[] } } }) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new RuleError(issue?.message ?? "Invalid request.", 400, issue?.path[0] !== undefined ? String(issue.path[0]) : undefined);
  }
  return parsed.data;
}

/** After a failed version-checked write: was it deleted, or changed by someone else? */
export async function explainMiss(id: string): Promise<never> {
  if (await HostelRule.exists({ _id: id })) throw new RuleError(CHANGED, 409);
  throw new RuleError("This rule no longer exists.", 404);
}
