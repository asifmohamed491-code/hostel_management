"use client";

// Read-only: this file imports no add, edit, delete or publish controls. The
// API it calls returns published rules only.
import { useEffect, useState } from "react";
import { ScrollText, Search, ShieldAlert } from "lucide-react";

import {
  Badge,
  CATEGORY_ICONS,
  CategoryTag,
  FIELD,
  ListSkeleton,
  LoadError,
  PageHeader,
  RULE_CATEGORIES,
  effective,
} from "@/components/dashboard/content/rules/RulesParts";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { useStudentRules } from "@/hooks/useRules";
import { cn } from "@/lib/cn";
import type { StudentRule } from "@/lib/rules";

function RuleCard({ rule }: { rule: StudentRule }) {
  const [open, setOpen] = useState(false);
  const date = effective(rule);
  const long = rule.description.length > 160;
  return (
    <li
      className={cn(
        "sa-student-action-btn flex flex-col gap-2 rounded-2xl border bg-white/80 p-4 backdrop-blur-md",
        rule.priority === "important" ? "border-primary/40" : "border-slate-200/80"
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CategoryTag category={rule.category} />
        {rule.priority === "important" && <Badge tone="important">Important</Badge>}
      </div>
      <p className="break-words text-[14.5px] font-semibold text-heading">{rule.title}</p>
      <p className={cn("whitespace-pre-line break-words text-[12.5px] font-medium text-heading/70", long && !open && "line-clamp-3")}>
        {rule.description}
      </p>
      {long && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="self-start text-[12px] font-semibold text-primary hover:underline">
          {open ? "Show less" : "Read more"}
        </button>
      )}
      {date && <p className="text-[11.5px] font-medium text-heading/45">Effective {date}</p>}
    </li>
  );
}

export function StudentRules() {
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState(""); // debounced copy of query
  const { data, ready, error, reload } = useStudentRules({ query: search, category });

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  if (!data) {
    return (
      <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
        {error ? <LoadError message={error} onRetry={reload} /> : <ListSkeleton />}
      </div>
    );
  }

  const total = data.counts.all ?? 0;
  const important = data.rules.filter((r) => r.priority === "important");
  const others = data.rules.filter((r) => r.priority !== "important");

  return (
    <DashboardReveal className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader
        home="/dashboard/student"
        subtitle="Please follow these guidelines to maintain a safe and comfortable hostel environment."
      >
        <p className="mt-2 text-[14px] font-semibold text-primary">
          {total} published {total === 1 ? "rule" : "rules"}
        </p>
      </PageHeader>
      {error && <LoadError message={error} onRetry={reload} />}

      {total === 0 ? (
        <div className="rounded-[22px] border border-white/60 bg-white/70 px-4 py-14 text-center backdrop-blur-[20px]">
          <ScrollText className="mx-auto h-7 w-7 text-primary" aria-hidden />
          <p className="mt-3 text-[15px] font-semibold text-heading">No rules have been published yet.</p>
          <p className="mt-1 text-[12.5px] font-medium text-heading/50">Check back later or ask your warden.</p>
        </div>
      ) : (
        <>
          <label className="relative block">
            <span className="sr-only">Search rules</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" />
            <input type="search" value={query} maxLength={60} onChange={(e) => setQuery(e.target.value)} placeholder="Search by title or description" className={`${FIELD} pl-9`} />
          </label>

          <div role="group" aria-label="Categories" className="flex flex-wrap gap-2">
            {[{ id: "all", label: "All Rules" }, ...RULE_CATEGORIES].map((c) => {
              const Icon = c.id === "all" ? ScrollText : CATEGORY_ICONS[c.id as keyof typeof CATEGORY_ICONS];
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={category === c.id}
                  onClick={() => setCategory(c.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                    category === c.id ? "border-primary bg-primary text-white" : "border-slate-200/80 bg-white/80 text-heading/70 hover:border-primary/40"
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                  {c.label} ({data.counts[c.id] ?? 0})
                </button>
              );
            })}
          </div>

          <div aria-live="polite">
          <DashboardSwap id={`${search}|${category}`} ready={ready} className={cn("flex flex-col gap-4", !ready && "opacity-60 transition-opacity")}>
            {data.rules.length === 0 ? (
              <p className="py-10 text-center text-[13px] font-medium text-heading/50">No rules match your search or category.</p>
            ) : (
              <>
                {important.length > 0 && (
                  <section aria-labelledby="important-rules" className="rounded-[22px] border border-primary/30 bg-primary/[0.06] p-4">
                    <h2 id="important-rules" className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-heading">
                      <ShieldAlert className="h-[18px] w-[18px] text-primary" aria-hidden />
                      Important Rules
                    </h2>
                    <ul data-rows className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                      {important.map((r) => (
                        <RuleCard key={r.id} rule={r} />
                      ))}
                    </ul>
                  </section>
                )}
                {others.length > 0 && (
                  <section aria-labelledby="other-rules">
                    <h2 id="other-rules" className="mb-3 text-[15px] font-semibold text-heading">
                      {important.length > 0 ? "Other Rules" : "Rules"}
                    </h2>
                    <ul data-rows className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                      {others.map((r) => (
                        <RuleCard key={r.id} rule={r} />
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}
          </DashboardSwap>
          </div>
        </>
      )}
    </DashboardReveal>
  );
}
