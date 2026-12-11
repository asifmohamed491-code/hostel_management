import type { Metadata } from "next";
import { WardenFoodMenu } from "@/components/dashboard/content/food-menu/WardenFoodMenu";

export const metadata: Metadata = {
  title: "Food Menu | OASYS Hostel Management",
};

export default function FoodMenuPage() {
  return <WardenFoodMenu />;
}
