// GET (view), PATCH (edit) and DELETE one rule. Wardens only; every Warden can
// change every rule. Edits and deletes carry the version the Warden saw.
import { NextRequest } from "next/server";

import { RuleError, explainMiss, readJson, requireRole, ruleFailure, ruleId, ruleResponse, toRule } from "@/lib/rules-server";
import { normalizeTitle, titleKey, updateRuleSchema } from "@/lib/rules-validation";
import { HostelRule } from "@/models/HostelRule";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: NextRequest, context: Context) {
  try {
    await requireRole(request, "warden");
    const doc = await HostelRule.findById(ruleId((await context.params).id)).lean();
    if (!doc) throw new RuleError("This rule no longer exists.", 404);
    return ruleResponse({ rule: toRule(doc) });
  } catch (error) {
    return ruleFailure(error);
  }
}

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const userId = await requireRole(request, "warden");
    const id = ruleId((await context.params).id);
    const { version, ...input } = await readJson(request, updateRuleSchema);
    const title = normalizeTitle(input.title);

    const doc = await HostelRule.findOneAndUpdate(
      { _id: id, version },
      { $set: { ...input, title, titleKey: titleKey(title), updatedBy: userId }, $inc: { version: 1 } },
      { new: true, runValidators: true }
    ).lean();
    if (!doc) return await explainMiss(id);
    return ruleResponse({ rule: toRule(doc) });
  } catch (error) {
    return ruleFailure(error);
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  try {
    await requireRole(request, "warden");
    const id = ruleId((await context.params).id);
    const version = Number(request.nextUrl.searchParams.get("version"));
    if (!Number.isInteger(version) || version < 1) throw new RuleError("Invalid request.", 400);

    const result = await HostelRule.deleteOne({ _id: id, version });
    if (result.deletedCount === 0) return await explainMiss(id);
    return ruleResponse({ message: "Rule deleted." });
  } catch (error) {
    return ruleFailure(error);
  }
}
