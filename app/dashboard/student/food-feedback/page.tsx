import type { Metadata } from "next";
import { StudentFoodFeedback } from "@/components/dashboard/content/food-feedback/StudentFoodFeedback";

export const metadata: Metadata = {
  title: "Food Feedback | OASYS Hostel Management",
};

export default function StudentFoodFeedbackPage() {
  return <StudentFoodFeedback />;
}
