// DELETE /api/food-menu/overrides?date=&meal= — return a date to the weekly menu.
import { NextRequest } from "next/server";

import { MenuError, menuError, menuResponse, requireMenuUser } from "@/lib/food-menu-server";
import { slotSchema } from "@/lib/food-menu-validation";
import { FoodMenu } from "@/models/FoodMenu";

export async function DELETE(request: NextRequest) {
  try {
    await requireMenuUser(request, true);
    const params = request.nextUrl.searchParams;
    const slot = slotSchema.pick({ date: true, meal: true }).safeParse({ date: params.get("date"), meal: params.get("meal") });
    if (!slot.success) throw new MenuError("Invalid request.", 400);

    await FoodMenu.deleteOne({ scope: "date", day: slot.data.date, meal: slot.data.meal });
    return menuResponse({ message: "Weekly menu restored." });
  } catch (error) {
    return menuError(error);
  }
}
