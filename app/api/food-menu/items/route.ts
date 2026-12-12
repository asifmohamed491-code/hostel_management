// POST /api/food-menu/items — a Warden adds an item to a meal.
import { NextRequest } from "next/server";
import { Types } from "mongoose";

import { MenuError, assertUniqueName, changeSlot, menuError, menuResponse, requireMenuUser } from "@/lib/food-menu-server";
import { createItemSchema } from "@/lib/food-menu-validation";

export async function POST(request: NextRequest) {
  try {
    const userId = await requireMenuUser(request, true);
    const parsed = createItemSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new MenuError(parsed.error.issues[0]?.message ?? "Invalid request.", 400);

    const { scope, date, meal, name, description, startTime, endTime } = parsed.data;
    await changeSlot(userId, scope, date, meal, (draft) => {
      assertUniqueName(draft.items, name);
      draft.items.push({ _id: new Types.ObjectId(), name, description, version: 1 });
      if (startTime) draft.startTime = startTime;
      if (endTime) draft.endTime = endTime;
    });
    return menuResponse({ message: "Added." }, 201);
  } catch (error) {
    return menuError(error);
  }
}
