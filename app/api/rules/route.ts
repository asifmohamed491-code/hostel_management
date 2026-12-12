// Warden APIs for the global rules.
//   GET  /api/rules?page&limit&query&category&status — filtered page plus summary of ALL rules
//   POST /api/rules                                   — create
import { NextRequest } from "next/server";

import { escapeRegex, createRuleSchema, listQuerySchema, normalizeTitle, titleKey } from "@/lib/rules-validation";
import { readJson, requireRole, ruleFailure, ruleResponse, toRule } from "@/lib/rules-server";
import type { RuleListResponse } from "@/lib/rules";
import { HostelRule } from "@/models/HostelRule";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireRole(request, "warden");
    const q = listQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));

    const filter: Record<string, unknown> = {};
    if (q.category) filter.category = q.category;
    if (q.status) filter.status = q.status;
    if (q.query) {
      const needle = new RegExp(escapeRegex(q.query), "i");
      filter.$or = [{ title: needle }, { description: needle }];
    }

    const [total, published, categories, matching] = await Promise.all([
      HostelRule.countDocuments(),
      HostelRule.countDocuments({ status: "published" }),
      HostelRule.distinct("category"),
      HostelRule.countDocuments(filter),
    ]);
    const totalPages = Math.max(1, Math.ceil(matching / q.limit));
    const page = Math.min(q.page, totalPages);
    const docs = await HostelRule.find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .skip((page - 1) * q.limit)
      .limit(q.limit)
      .lean();

    const body: RuleListResponse = {
      rules: docs.map(toRule),
      total: matching,
      page,
      limit: q.limit,
      totalPages,
      summary: { total, published, draft: total - published, categories: categories.length },
    };
    return ruleResponse(body);
  } catch (error) {
    return ruleFailure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const userId = await requireRole(request, "warden");
    const input = await readJson(request, createRuleSchema);
    const title = normalizeTitle(input.title);

    // createdBy / updatedBy come from the session, never from the request.
    const rule = await HostelRule.create({
      ...input,
      title,
      titleKey: titleKey(title),
      createdBy: userId,
      updatedBy: userId,
    });
    return ruleResponse({ rule: toRule(rule.toObject()) }, 201);
  } catch (error) {
    return ruleFailure(error);
  }
}
