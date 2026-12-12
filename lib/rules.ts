// Shared Rules & Regulations data shape for the Warden and Student pages.
// One global rule set for the whole hostel: no block, room or student field.
export const RULE_CATEGORIES = [
  { id: "timings", label: "Hostel Timings" },
  { id: "attendance", label: "Attendance" },
  { id: "discipline", label: "Discipline" },
  { id: "cleanliness", label: "Cleanliness" },
  { id: "visitors", label: "Visitors" },
  { id: "leave", label: "Leave & Outing" },
  { id: "safety", label: "Safety & Security" },
  { id: "property", label: "Hostel Property" },
  { id: "prohibited", label: "Prohibited Activities" },
] as const;

export type RuleCategoryId = (typeof RULE_CATEGORIES)[number]["id"];
export type RulePriority = "normal" | "important";
export type RuleStatus = "draft" | "published";

export interface Rule {
  id: string;
  title: string;
  category: RuleCategoryId;
  description: string;
  priority: RulePriority;
  status: RuleStatus;
  /** YYYY-MM-DD, or null when not set. */
  effectiveDate: string | null;
  /** ISO timestamp of the last change. */
  updatedAt: string;
  /** Changes on every edit; sent back so a stale edit is refused. */
  version: number;
}

/** What a Student receives: published rules only, no internal fields. */
export type StudentRule = Omit<Rule, "status" | "version">;

export interface RuleSummary {
  total: number;
  published: number;
  draft: number;
  categories: number;
}

export interface RuleListResponse {
  rules: Rule[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  summary: RuleSummary;
}

export interface StudentRuleResponse {
  rules: StudentRule[];
  /** Published rules per category, and in all (ignores the current filters). */
  counts: Record<string, number>;
}

export const RULES_PAGE_SIZE = 20;

export const categoryLabel = (id: RuleCategoryId) => RULE_CATEGORIES.find((c) => c.id === id)?.label ?? id;

export const matchesSearch = (rule: Rule, query: string) => {
  const needle = query.trim().toLowerCase();
  return !needle || rule.title.toLowerCase().includes(needle) || rule.description.toLowerCase().includes(needle);
};

export const formatUpdated = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
