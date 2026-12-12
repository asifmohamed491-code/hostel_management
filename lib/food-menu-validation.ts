import { z } from "zod";
import { fromKey, toKey } from "@/lib/food-menu";

export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Select a date")
  .refine((v) => !Number.isNaN(fromKey(v).getTime()) && toKey(fromKey(v)) === v, "Select a valid date");

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Select a valid time");

export const slotSchema = z.object({
  scope: z.enum(["weekly", "date"]),
  date: dateSchema,
  meal: z.enum(["breakfast", "lunch", "dinner"]),
});

const itemFields = {
  name: z.string().trim().min(2, "Enter the food item name").max(60, "Name is too long"),
  description: z.string().trim().max(160, "Keep it under 160 characters"),
  // Sent only when changed, so one Warden can't undo another's timing by accident.
  startTime: time.optional(),
  endTime: time.optional(),
};

export const createItemSchema = slotSchema.extend(itemFields).strict();

export const updateItemSchema = slotSchema
  .extend({
    ...itemFields,
    version: z.number().int().positive(),
    /** Where the item is now, when it is being moved. */
    from: z.object({ date: dateSchema, meal: slotSchema.shape.meal }),
  })
  .strict();
