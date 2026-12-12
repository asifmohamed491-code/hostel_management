// PATCH / DELETE one item. Moving it adds to the new meal before removing it
// from the old one, so a failure can duplicate an item but never lose it.
import { NextRequest } from "next/server";
import { Types } from "mongoose";

import {
  CHANGED,
  MenuError,
  assertUniqueName,
  changeSlot,
  findCurrent,
  menuError,
  menuResponse,
  readEffective,
  requireMenuUser,
} from "@/lib/food-menu-server";
import { slotSchema, updateItemSchema } from "@/lib/food-menu-validation";
import { weekdayOf } from "@/lib/food-menu";

type Context = { params: Promise<{ id: string }> };

async function itemId(context: Context) {
  const { id } = await context.params;
  if (!/^[a-f\d]{24}$/i.test(id)) throw new MenuError("Invalid item ID.", 400);
  return id;
}

export async function PATCH(request: NextRequest, context: Context) {
  try {
    const userId = await requireMenuUser(request, true);
    const id = await itemId(context);
    const parsed = updateItemSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new MenuError(parsed.error.issues[0]?.message ?? "Invalid request.", 400);

    const { scope, date, meal, name, description, version, from, startTime, endTime } = parsed.data;
    const moving =
      meal !== from.meal || (scope === "weekly" ? weekdayOf(date) !== weekdayOf(from.date) : date !== from.date);

    const source = await readEffective(scope, from.date, from.meal);
    findCurrent(source?.items ?? [], id, version);

    await changeSlot(userId, scope, date, meal, (draft) => {
      assertUniqueName(draft.items, name, id);
      const next = { _id: new Types.ObjectId(id), name, description, version: version + 1 };
      if (moving) {
        // The target may already hold a copy of this id (shared by overrides).
        if (draft.items.some((i) => String(i._id) === id)) next._id = new Types.ObjectId();
        draft.items.push(next);
      } else {
        findCurrent(draft.items, id, version);
        draft.items = draft.items.map((i) => (String(i._id) === id ? next : i));
      }
      if (startTime) draft.startTime = startTime;
      if (endTime) draft.endTime = endTime;
    });

    if (moving) {
      await changeSlot(userId, scope, from.date, from.meal, (draft) => {
        draft.items = draft.items.filter((i) => String(i._id) !== id);
      });
    }
    return menuResponse({ message: "Updated." });
  } catch (error) {
    return menuError(error);
  }
}

export async function DELETE(request: NextRequest, context: Context) {
  try {
    const userId = await requireMenuUser(request, true);
    const id = await itemId(context);
    const params = request.nextUrl.searchParams;
    const slot = slotSchema.safeParse(Object.fromEntries(["scope", "date", "meal"].map((k) => [k, params.get(k)])));
    const version = Number(params.get("version"));
    if (!slot.success || !Number.isInteger(version)) throw new MenuError("Invalid request.", 400);

    const { scope, date, meal } = slot.data;
    const source = await readEffective(scope, date, meal);
    if (!source) throw new MenuError(CHANGED, 409);
    findCurrent(source.items, id, version);

    await changeSlot(userId, scope, date, meal, (draft) => {
      findCurrent(draft.items, id, version);
      draft.items = draft.items.filter((i) => String(i._id) !== id);
    });
    return menuResponse({ message: "Deleted." });
  } catch (error) {
    return menuError(error);
  }
}
