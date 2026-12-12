import type { Metadata } from "next";
import { StudentRules } from "@/components/dashboard/content/rules/StudentRules";

export const metadata: Metadata = {
  title: "Rules & Regulations | OASYS Hostel Management",
};

export default function RulesRegulationsPage() {
  return <StudentRules />;
}
