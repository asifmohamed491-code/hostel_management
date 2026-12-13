import { z } from "zod";

import { MAINT_CATEGORIES } from "@/lib/maintenance";
import { fromKey, toKey } from "@/lib/food-menu";

const category = z.enum(MAINT_CATEGORIES as unknown as [string, ...string[]], { errorMap: () => ({ message: "Select a category" }) });
const fields = {
  title: z.string().trim().min(1, "Enter the issue title").max(100, "Title must be 100 characters or less"),
  category,
  description: z.string().trim().min(1, "Describe the issue").max(1000, "Description must be 1000 characters or less"),
  priority: z.enum(["normal", "urgent"], { errorMap: () => ({ message: "Select a priority" }) }),
  clientToken: z.string().min(8).max(64).regex(/^[\w-]+$/).optional(),
};

// .strict(): a Student cannot send block, room, student id, role or status; unknown fields are refused.
export const studentCreateSchema = z.object(fields).strict();
export const wardenCreateSchema = z
  .object({
    ...fields,
    block: z.string().trim().min(1, "Select a hostel block").max(60),
    room: z.string().trim().max(20, "Room number is too long").optional().nullable(),
  })
  .strict();

const note = z.string().trim().min(1).max(500, "Keep it under 500 characters");
const version = z.number().int().positive();
export const startSchema = z.object({ version }).strict();
export const resolveSchema = z.object({ version, note: note.refine(Boolean, "Enter a resolution note") }).strict();
export const rejectSchema = z.object({ version, note }).strict();
export const remarksSchema = z.object({ version, note }).strict();
export const cancelSchema = z.object({ version: version.optional() }).strict();

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => toKey(fromKey(v)) === v);
export const listQuerySchema = z.object({
  view: z.enum(["open", "history"]).catch("open"),
  page: z.coerce.number().int().min(1).max(10000).catch(1),
  limit: z.coerce.number().int().min(1).max(50).catch(20),
  query: z.string().trim().max(60).catch(""),
  category: category.optional().catch(undefined),
  block: z.string().trim().max(60).optional().catch(undefined),
  priority: z.enum(["normal", "urgent"]).optional().catch(undefined),
  status: z.enum(["submitted", "in_progress", "resolved", "rejected", "cancelled"]).optional().catch(undefined),
  sort: z.enum(["newest", "oldest"]).catch("newest"),
  from: day.optional().catch(undefined),
  to: day.optional().catch(undefined),
});

export const escapeRegex = (v: string) => v.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
