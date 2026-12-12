// POST /api/rules/:id/publish and /api/rules/:id/unpublish (Wardens only).
import { NextRequest } from "next/server";

import { RuleError, explainMiss, readJson, requireRole, ruleFailure, ruleId, ruleResponse, toRule } from "@/lib/rules-server";
import { versionSchema } from "@/lib/rules-validation";
import { HostelRule } from "@/models/HostelRule";

type Context = { params: Promise<{ id: string; action: string }> };

export async function POST(request: NextRequest, context: Context) {
  try {
    const userId = await requireRole(request, "warden");
    const { id: rawId, action } = await context.params;
    if (action !== "publish" && action !== "unpublish") throw new RuleError("Unknown action.", 404);
    const id = ruleId(rawId);
    const { version } = await readJson(request, versionSchema);

    const doc = await HostelRule.findOneAndUpdate(
      { _id: id, version },
      { $set: { status: action === "publish" ? "published" : "draft", updatedBy: userId }, $inc: { version: 1 } },
      { new: true }
    ).lean();
    if (!doc) return await explainMiss(id);
    return ruleResponse({ rule: toRule(doc) });
  } catch (error) {
    return ruleFailure(error);
  }
}
