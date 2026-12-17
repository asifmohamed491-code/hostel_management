import type { Metadata } from "next";
import { WardenFoodFeedback } from "@/components/dashboard/content/food-feedback/WardenFoodFeedback";

export const metadata: Metadata = {
  title: "Food Feedback | OASYS Hostel Management",
};

export default function WardenFoodFeedbackPage() {
  return <WardenFoodFeedback />;
}
