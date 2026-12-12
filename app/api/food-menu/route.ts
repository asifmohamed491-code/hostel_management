// GET /api/food-menu?from=YYYY-MM-DD&to=YYYY-MM-DD — the resolved global menu.
import { NextRequest } from "next/server";

import { MEALS, addDays, todayKey, weekdayOf, type FoodMenuResponse } from "@/lib/food-menu";
import { MenuError, menuError, menuResponse, requireMenuUser } from "@/lib/food-menu-server";
import { dateSchema } from "@/lib/food-menu-validation";
import { FoodMenu } from "@/models/FoodMenu";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    await requireMenuUser(request, false);

    const from = dateSchema.safeParse(request.nextUrl.searchParams.get("from"));
    const to = dateSchema.safeParse(request.nextUrl.searchParams.get("to"));
    if (!from.success || !to.success || to.data < from.data || addDays(from.data, 30) < to.data) {
      throw new MenuError("Select a date range of up to 31 days.", 400);
    }

    const dates = new Set([todayKey()]);
    for (let date = from.data; date <= to.data; date = addDays(date, 1)) dates.add(date);

    const docs = await FoodMenu.find({
      $or: [{ scope: "weekly" }, { scope: "date", day: { $in: [...dates] } }],
    }).lean();
    const bySlot = new Map(docs.map((d) => [`${d.scope}|${d.day}|${d.meal}`, d]));

    const body: FoodMenuResponse = { from: from.data, to: to.data, items: [], overrides: [] };
    for (const date of dates) {
      for (const { id: meal } of MEALS) {
        const override = bySlot.get(`date|${date}|${meal}`);
        const slot = override ?? bySlot.get(`weekly|${weekdayOf(date)}|${meal}`);
        if (override) {
          body.overrides.push({ date, meal, startTime: override.startTime, endTime: override.endTime });
        }
        for (const item of slot?.items ?? []) {
          body.items.push({
            id: String(item._id),
            date,
            meal,
            name: item.name,
            description: item.description,
            version: item.version,
            startTime: slot!.startTime,
            endTime: slot!.endTime,
          });
        }
      }
    }
    return menuResponse(body);
  } catch (error) {
    return menuError(error);
  }
}
