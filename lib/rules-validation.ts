import { z } from "zod";

import { fromKey, toKey } from "@/lib/food-menu";
import { RULE_CATEGORIES } from "@/lib/rules";

const categoryIds = RULE_CATEGORIES.map((c) => c.id) as [string, ...string[]];

export const normalizeTitle = (title: string) => title.trim().replace(/\s+/g, " ");
export const titleKey = (title: string) => normalizeTitle(title).toLowerCase();

const effectiveDate = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || (/^\d{4}-\d{2}-\d{2}$/.test(v) && toKey(fromKey(v)) === v), "Enter a valid effective date");

const fields = {
  title: z.string().trim().min(1, "Enter the rule title").max(100, "Title must be 100 characters or less"),
  category: z.enum(categoryIds, { errorMap: () => ({ message: "Select a category" }) }),
  description: z.string().trim().min(1, "Enter the rule description").max(1000, "Description must be 1000 characters or less"),
  priority: z.enum(["normal", "important"], { errorMap: () => ({ message: "Select a priority" }) }),
  status: z.enum(["draft", "published"], { errorMap: () => ({ message: "Select a status" }) }),
  effectiveDate,
};

// .strict(): fields such as createdBy, updatedBy or role are refused, not ignored.
export const createRuleSchema = z.object(fields).strict();
export const updateRuleSchema = z.object({ ...fields, version: z.number().int().positive() }).strict();
export const versionSchema = z.object({ version: z.number().int().positive() }).strict();

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).catch(1),
  limit: z.coerce.number().int().min(1).max(50).catch(20),
  query: z.string().trim().max(60).catch(""),
  category: z.enum(categoryIds).optional().catch(undefined),
  status: z.enum(["draft", "published"]).optional().catch(undefined),
});

export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
