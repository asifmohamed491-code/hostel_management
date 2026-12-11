import type { Metadata } from "next";
import { StudentFoodMenu } from "@/components/dashboard/content/food-menu/StudentFoodMenu";

export const metadata: Metadata = {
  title: "Food Menu | OASYS Hostel Management",
};

export default function FoodMenuPage() {
  return <StudentFoodMenu />;
}
