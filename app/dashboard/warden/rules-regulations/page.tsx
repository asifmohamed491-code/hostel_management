import type { Metadata } from "next";
import { WardenRules } from "@/components/dashboard/content/rules/WardenRules";

export const metadata: Metadata = {
  title: "Rules & Regulations | OASYS Hostel Management",
};

export default function RulesRegulationsPage() {
  return <WardenRules />;
}
