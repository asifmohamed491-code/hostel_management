// GET /api/student/rules?query=&category= — published rules for every Student.
// "status" is not a parameter: the filter below is fixed, so drafts cannot be
// requested however the URL is changed.
import { NextRequest } from "next/server";

import { RULE_CATEGORIES, type StudentRuleResponse } from "@/lib/rules";
import { listQuerySchema, escapeRegex } from "@/lib/rules-validation";
import { requireRole, ruleFailure, ruleResponse } from "@/lib/rules-server";
import { HostelRule } from "@/models/HostelRule";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireRole(request, "student");
    const q = listQuerySchema.parse(Object.fromEntries(request.nextUrl.searchParams));

    const filter: Record<string, unknown> = { status: "published" };
    if (q.category) filter.category = q.category;
    if (q.query) {
      const needle = new RegExp(escapeRegex(q.query), "i");
      filter.$or = [{ title: needle }, { description: needle }];
    }

    const [docs, grouped] = await Promise.all([
      HostelRule.find(filter)
        .select("title category description priority effectiveDate updatedAt") // nothing internal
        .sort({ createdAt: 1, _id: 1 })
        .limit(500)
        .lean(),
      HostelRule.aggregate<{ _id: string; n: number }>([
        { $match: { status: "published" } },
        { $group: { _id: "$category", n: { $sum: 1 } } },
      ]),
    ]);

    const counts: Record<string, number> = Object.fromEntries(RULE_CATEGORIES.map((c) => [c.id, 0]));
    for (const g of grouped) counts[g._id] = g.n;
    counts.all = grouped.reduce((sum, g) => sum + g.n, 0);

    const body: StudentRuleResponse = {
      rules: docs.map((d) => ({
        id: String(d._id),
        title: d.title,
        category: d.category,
        description: d.description,
        priority: d.priority,
        effectiveDate: d.effectiveDate ?? null,
        updatedAt: d.updatedAt.toISOString(),
      })),
      counts,
    };
    return ruleResponse(body);
  } catch (error) {
    return ruleFailure(error);
  }
}
