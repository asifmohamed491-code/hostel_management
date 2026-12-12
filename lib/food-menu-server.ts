// Server rules for the global menu. Every change to a meal goes through
// changeSlot(), which retries if another Warden saved in between.
import { NextRequest, NextResponse } from "next/server";
import { Types } from "mongoose";

import { getAuthPayload } from "@/lib/auth";
import { MEALS, weekdayOf, type MealId, type MenuScope } from "@/lib/food-menu";
import { connectToDatabase } from "@/lib/mongodb";
import { FoodMenu, type IFoodMenuItem } from "@/models/FoodMenu";
import { User } from "@/models/User";

export class MenuError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export const CHANGED = "This item was changed by someone else. Review it and try again.";

/** Reading: Wardens and Students. Writing: Wardens. A user's block is never checked. */
export async function requireMenuUser(request: NextRequest, write: boolean) {
  const payload = getAuthPayload(request);
  if (!payload || !Types.ObjectId.isValid(payload.userId)) throw new MenuError("Not authenticated.", 401);
  await connectToDatabase();
  const user = await User.findById(payload.userId).select("role").lean();
  if (!user) throw new MenuError("Not authenticated.", 401);
  const allowed = write ? ["warden"] : ["warden", "student"];
  if (!allowed.includes(user.role)) {
    throw new MenuError(write ? "Only a Warden can change the food menu." : "Not allowed.", 403);
  }
  await FoodMenu.init(); // the unique index must exist before the first write
  return payload.userId;
}

export function menuResponse(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function menuError(error: unknown) {
  if (error instanceof MenuError) return menuResponse({ message: error.message }, error.status);
  console.error("Food menu error:", error);
  return menuResponse({ message: "Something went wrong. Please try again." }, 500);
}

const dayKey = (scope: MenuScope, date: string) => (scope === "weekly" ? weekdayOf(date) : date);

/** The meal as it applies on that date: the override if any, else the weekly one. */
export async function readEffective(scope: MenuScope, date: string, meal: MealId) {
  const override = await FoodMenu.findOne({ scope: "date", day: date, meal }).lean();
  // A weekly change made from an overridden date would not show there; refuse it.
  if (scope === "weekly" && override) {
    throw new MenuError("This date has a special menu. Change it for this date only.", 409);
  }
  return override ?? FoodMenu.findOne({ scope: "weekly", day: weekdayOf(date), meal }).lean();
}

interface Draft {
  startTime: string;
  endTime: string;
  items: IFoodMenuItem[];
}

export async function changeSlot(
  userId: string,
  scope: MenuScope,
  date: string,
  meal: MealId,
  change: (draft: Draft) => void
) {
  const day = dayKey(scope, date);
  const usual = MEALS.find((m) => m.id === meal)!;

  for (let attempt = 0; attempt < 8; attempt += 1) {
    // Throws for a weekly change made from a date that has a special menu.
    if (scope === "weekly") await readEffective(scope, date, meal);
    const current = await FoodMenu.findOne({ scope, day, meal }).lean();
    // A new date override starts as a copy of the weekly meal (same item ids).
    const base = current ?? (await readEffective(scope, date, meal));
    const draft: Draft = {
      startTime: base?.startTime ?? usual.start,
      endTime: base?.endTime ?? usual.end,
      items: (base?.items ?? []).map((item) => ({ ...item })),
    };
    change(draft);
    if (draft.endTime <= draft.startTime) throw new MenuError("End time must be after the start time", 400);
    if (draft.items.length > 30) throw new MenuError("A meal can have at most 30 items.", 400);

    if (!current) {
      try {
        await FoodMenu.create({ scope, day, meal, ...draft, updatedBy: userId });
        return;
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
        continue; // someone else created it first
      }
    }
    const result = await FoodMenu.updateOne(
      { _id: current._id, revision: current.revision },
      { $set: { ...draft, updatedBy: userId }, $inc: { revision: 1 } },
      { runValidators: true }
    );
    if (result.modifiedCount === 1) return;
  }
  throw new MenuError("The menu is busy. Please try again.", 409);
}

export function assertUniqueName(items: IFoodMenuItem[], name: string, exceptId?: string) {
  const wanted = name.toLowerCase();
  if (items.some((i) => String(i._id) !== exceptId && i.name.toLowerCase() === wanted)) {
    throw new MenuError(`${name} is already in this meal.`, 409);
  }
}

export function findCurrent(items: IFoodMenuItem[], id: string, version: number) {
  const item = items.find((i) => String(i._id) === id);
  if (!item || item.version !== version) throw new MenuError(CHANGED, 409);
  return item;
}
