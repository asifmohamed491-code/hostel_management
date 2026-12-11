// TEMPORARY SAMPLE DATA (Phase 1) for the current week only. Delete in Phase 2.
import { MEALS, todayKey, weekOf, type FoodItem, type MealId } from "@/lib/food-menu";

const MENU: Record<MealId, string[][]> = {
  breakfast: [["Idli", "Sambar", "Coconut Chutney"], ["Dosa", "Sambar", "Tomato Chutney"]],
  lunch: [["Rice", "Sambar", "Rasam", "Poriyal", "Curd"], ["Rice", "Kara Kuzhambu", "Rasam", "Kootu", "Curd"]],
  dinner: [["Chapati", "Vegetable Kurma", "Rice"], ["Idiyappam", "Vegetable Stew", "Rice"]],
};

export function sampleFoodItems(): FoodItem[] {
  return weekOf(todayKey()).flatMap((date, day) =>
    MEALS.flatMap(({ id: meal, start, end }) =>
      (MENU[meal][day % 2] ?? []).map((name, i) => ({
        id: `sample-${date}-${meal}-${i}`,
        date,
        meal,
        name,
        startTime: start,
        endTime: end,
        description: "",
      }))
    )
  );
}
