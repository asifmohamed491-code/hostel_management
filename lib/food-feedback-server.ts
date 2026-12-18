// lib/food-feedback-server.ts
//
// Server rules for Food Feedback (Phase 2: MongoDB). The same rules the Phase 1
// preview store enforced, now on the server:
//  - a Student submits for TODAY's meals only, one entry per meal and date, and
//    may edit it the same day; older entries are read-only
//  - any Warden can review or respond to any entry; an action another Warden
//    already took is refused instead of applied twice
import { z } from "zod";

import { COMMENT_MAX, RESPONSE_MAX, formatFeedbackId, type FoodFeedback as FeedbackDto } from "@/lib/food-feedback";
import type { IFoodFeedback } from "@/models/FoodFeedback";

const star = z.number().int().min(1, "Please complete all ratings before submitting.").max(5);

export const submitSchema = z.object({
  meal: z.enum(["breakfast", "lunch", "dinner"]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  ratings: z.object({ overall: star, taste: star, quality: star, quantity: star, hygiene: star }),
  comment: z.string().trim().max(COMMENT_MAX, `Keep the comment under ${COMMENT_MAX} characters.`).default(""),
  mealStart: z.string().trim().max(5).default(""),
  mealEnd: z.string().trim().max(5).default(""),
  menuItems: z.array(z.string().trim().max(80)).max(30).default([]),
});

export const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("review") }),
  z.object({
    action: z.literal("respond"),
    text: z.string().trim().min(1, "Enter a response before submitting.").max(RESPONSE_MAX, `Keep the response under ${RESPONSE_MAX} characters.`),
  }),
]);

/** "FF-0012" -> 12, or null. */
export function parseFeedbackId(id: string): number | null {
  const match = /^FF-(\d{1,9})$/.exec(id);
  return match ? Number(match[1]) : null;
}

type Lean = Pick<
  IFoodFeedback,
  "seq" | "student" | "studentInfo" | "meal" | "date" | "mealStart" | "mealEnd" | "menuItems" | "ratings" | "comment" | "status" | "reviewedAt" | "reviewedBy" | "response" | "createdAt" | "updatedAt"
>;

const iso = (d: Date | string | undefined | null) => (d ? new Date(d).toISOString() : null);
const actor = (a: { id: string; name: string; block?: string } | undefined | null) =>
  a ? { key: a.id, name: a.name, block: a.block || "All blocks" } : null;

/** The shape the Student and Warden pages already use (lib/food-feedback.ts). */
export function toFeedbackDto(doc: Lean): FeedbackDto {
  return {
    id: formatFeedbackId(doc.seq),
    student: {
      key: doc.student.toString(),
      name: doc.studentInfo.name,
      registerNumber: doc.studentInfo.registerNumber || "Not assigned",
      block: doc.studentInfo.block || "Not assigned",
      room: doc.studentInfo.room || "Not assigned",
    },
    meal: doc.meal,
    date: doc.date,
    mealStart: doc.mealStart,
    mealEnd: doc.mealEnd,
    menuItems: doc.menuItems ?? [],
    ratings: { ...doc.ratings },
    comment: doc.comment ?? "",
    status: doc.status,
    createdAt: iso(doc.createdAt)!,
    updatedAt: iso(doc.updatedAt)!,
    reviewedAt: iso(doc.reviewedAt),
    reviewedBy: actor(doc.reviewedBy),
    response: doc.response ? { text: doc.response.text, at: iso(doc.response.at)!, by: actor(doc.response.by)! } : null,
    sample: false,
  };
}
