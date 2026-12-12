"use client";

// Pieces shared by the Warden and Student Rules & Regulations pages.
import Link from "next/link";
import {
  Ban,
  Building2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  DoorOpen,
  Gavel,
  Info,
  ShieldCheck,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/food-menu";
import { RULE_CATEGORIES, categoryLabel, type Rule, type RuleCategoryId } from "@/lib/rules";

export const CATEGORY_ICONS: Record<RuleCategoryId, LucideIcon> = {
  timings: Clock,
  attendance: ClipboardCheck,
  discipline: Gavel,
  cleanliness: Sparkles,
  visitors: Users,
  leave: DoorOpen,
  safety: ShieldCheck,
  property: Building2,
  prohibited: Ban,
};

export const GLASS =
  "sa-student-action-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 " +
  "text-[12.5px] font-semibold text-heading/70 hover:border-primary/40 hover:text-heading disabled:opacity-50 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

export const PRIMARY =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-white " +
  "shadow-md shadow-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

export const FIELD =
  "sa-student-action-btn w-full rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2.5 text-[12.5px] font-medium text-heading " +
  "backdrop-blur-md placeholder:text-heading/40 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30";

export function CategoryTag({ category }: { category: RuleCategoryId }) {
  const Icon = CATEGORY_ICONS[category];
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-heading/60">
      <Icon className="h-3.5 w-3.5 text-primary" aria-hidden />
      {categoryLabel(category)}
    </span>
  );
}

export function Badge({ children, tone }: { children: React.ReactNode; tone: "important" | "published" | "draft" | "plain" }) {
  const tones = {
    important: "border-primary/40 bg-primary/10 text-primary",
    published: "border-emerald-200 bg-emerald-50 text-emerald-700",
    draft: "border-amber-300 bg-amber-50 text-amber-800",
    plain: "border-slate-200 bg-white/70 text-heading/55",
  };
  return <span className={cn("rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", tones[tone])}>{children}</span>;
}

export const effective = (rule: Rule) =>
  rule.effectiveDate ? formatDate(rule.effectiveDate, { day: "numeric", month: "short", year: "numeric" }) : null;

export function PageHeader({
  home,
  subtitle,
  note,
  children,
}: {
  home: string;
  subtitle: string;
  note: string;
  children?: React.ReactNode;
}) {
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">Rules &amp; Regulations</h1>
          <p className="mt-1 text-[13px] font-medium text-heading/55">{subtitle}</p>
          <nav aria-label="Breadcrumb" className="mt-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <Link href={home} className="hover:text-primary">
              Dashboard
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            <span aria-current="page" className="text-heading/70">
              Rules &amp; Regulations
            </span>
          </nav>
          {children}
        </div>
      </div>
      <p role="note" className="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50/90 px-3.5 py-2.5 text-[12.5px] font-semibold text-amber-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        {note}
      </p>
    </>
  );
}

export const PREVIEW_NOTE =
  "Preview only: sample rules, not official hostel policies. Changes stay in this browser and are not saved to the hostel records.";

export const ListSkeleton = () => (
  <div aria-busy="true" aria-label="Loading rules" className="h-[360px] animate-pulse rounded-[22px] bg-white/50" />
);

export { RULE_CATEGORIES };
