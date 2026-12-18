"use client";

// Warden view: ONE global list of feedback from every hostel block, whoever the Warden is. The
// filters drive everything below them: summary cards, charts and table are all built from the same
// filtered list of the shared preview store, so they can never disagree.
import { useCallback, useMemo, useState } from "react";
import { AlertTriangle, BarChart3, ChevronLeft, ChevronRight, ClipboardCheck, ClipboardList, Hourglass, MessageSquareText, SearchX, Star } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { WardenFeedbackFilters } from "@/components/dashboard/content/food-feedback/WardenFeedbackFilters";
import { WardenFeedbackList } from "@/components/dashboard/content/food-feedback/WardenFeedbackList";
import { WardenFeedbackModal } from "@/components/dashboard/content/food-feedback/WardenFeedbackModal";
import {
  FeedbackSkeleton,
  GLASS,
  IdentityProblem,
  PageHeader,
  PreviewNotice,
} from "@/components/dashboard/content/food-feedback/FeedbackParts";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { BarChart } from "@/components/dashboard/content/reports/ReportCharts";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { useWardenIdentity } from "@/hooks/useFeedbackIdentity";
import { useFoodFeedback } from "@/hooks/useFoodFeedback";
import {
  NO_FILTERS,
  applyFilters,
  distribution,
  formatAverage,
  hasActiveFilters,
  mealStats,
  sortFeedback,
  summarize,
  type FeedbackFilters,
} from "@/lib/food-feedback";
import { todayKey } from "@/lib/food-menu";

const PAGE_SIZE = 10;

export function WardenFoodFeedback() {
  const { identity, loading, switcher } = useWardenIdentity();
  const { ready, entries, actions } = useFoodFeedback();
  const [filters, setFilters] = useState<FeedbackFilters>(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [viewing, setViewing] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const dismiss = useCallback(() => setToast(null), []);

  const blocks = useMemo(() => [...new Set(entries.map((e) => e.student.block))].sort(), [entries]);
  const filtered = useMemo(() => sortFeedback(applyFilters(entries, filters)), [entries, filters]);
  const summary = useMemo(() => summarize(filtered), [filtered]);
  const meals = useMemo(() => mealStats(filtered), [filtered]);
  const stars = useMemo(() => distribution(filtered), [filtered]);

  const shell = (children: React.ReactNode) => <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">{children}</div>;
  if (!ready || loading) return shell(<FeedbackSkeleton />);
  if (!identity) return shell(<IdentityProblem role="warden" />);

  const filtering = hasActiveFilters(filters);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const first = (current - 1) * PAGE_SIZE;
  const shown = filtered.slice(first, first + PAGE_SIZE);

  const cards = [
    { label: "Total Feedback", value: String(summary.total), caption: filtering ? "matching filters" : "from every block", Icon: ClipboardList },
    { label: "Average Rating", value: formatAverage(summary.average), caption: "overall, out of 5", Icon: Star },
    { label: "Pending Review", value: String(summary.pending), caption: "not yet reviewed", Icon: Hourglass },
    { label: "Reviewed", value: String(summary.reviewed), caption: "no response yet", Icon: ClipboardCheck },
    { label: "Responded", value: String(summary.responded), caption: "response sent", Icon: MessageSquareText },
    { label: "Low Ratings", value: String(summary.low), caption: "1 to 2 stars", Icon: AlertTriangle },
  ];
  const maxStars = Math.max(1, ...stars.map((s) => s.count));

  function changeFilters(next: FeedbackFilters) {
    setFilters(next);
    setPage(1);
  }

  return (
    <DashboardReveal className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader home="/dashboard/warden" subtitle="Review and respond to meal feedback from every hostel block." date={todayKey()} />
      <PreviewNotice
        switcher={switcher}
        onReset={() => {
          actions.reset();
          setViewing(null);
          setToast({ id: Date.now(), type: "success", message: "Preview data was reset to the sample entries." });
        }}
      />

      <DashboardCard
        title="Search and Filters"
        subtitle="Cards, charts and the table below all follow these filters."
        icon={<SearchX className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="px-[15px] py-4 sm:px-[19px] sm:py-5"
      >
        <WardenFeedbackFilters filters={filters} onChange={changeFilters} blocks={blocks} />
      </DashboardCard>

      <div data-reveal-group className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-6">
        {cards.map(({ label, value, caption, Icon }) => (
          <div key={label} className="sa-dashboard-card sa-dashboard-card--stat rounded-[22px] border border-white/60 bg-white/70 p-4 backdrop-blur-[20px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-4 w-4" aria-hidden />
              </span>
            </div>
            <p data-count className="mt-2 text-2xl font-bold text-heading">{value}</p>
            <p className="text-[12px] font-medium text-heading/50">{caption}</p>
          </div>
        ))}
      </div>

      <div data-reveal-group className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <DashboardCard
          title="Meal-wise Rating Analysis"
          subtitle="Average overall rating out of 5, and number of entries"
          icon={<BarChart3 className="h-[18px] w-[18px]" />}
          className="sa-dashboard-card sa-dashboard-card--pearl"
          bodyClassName="px-[15px] py-4 sm:px-[19px] sm:py-5"
        >
          {summary.total === 0 ? (
            <p className="py-6 text-center text-[13px] font-medium text-heading/50">No feedback to chart.</p>
          ) : (
            <BarChart
              label="Average overall rating by meal"
              max={5}
              data={meals.map((m) => ({
                label: m.label,
                value: m.average ?? 0,
                note: m.count ? `${formatAverage(m.average)} (${m.count} ${m.count === 1 ? "entry" : "entries"})` : "No feedback",
              }))}
            />
          )}
        </DashboardCard>
        <DashboardCard
          title="Rating Distribution"
          subtitle="Entries per overall star rating"
          icon={<Star className="h-[18px] w-[18px]" />}
          className="sa-dashboard-card sa-dashboard-card--pearl"
          bodyClassName="px-[15px] py-4 sm:px-[19px] sm:py-5"
        >
          {summary.total === 0 ? (
            <p className="py-6 text-center text-[13px] font-medium text-heading/50">No feedback to chart.</p>
          ) : (
            <BarChart
              label="Entries per star rating"
              max={maxStars}
              data={stars.map((s) => ({ label: `${s.stars} ${s.stars === 1 ? "star" : "stars"}`, value: s.count, note: String(s.count) }))}
            />
          )}
        </DashboardCard>
      </div>

      <DashboardCard
        title="Student Feedback"
        subtitle={filtered.length ? `Showing ${first + 1} to ${first + shown.length} of ${filtered.length}` : "No entries"}
        icon={<MessageSquareText className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="flex flex-col gap-4 px-[15px] py-4 sm:px-[19px] sm:py-5"
      >
        <div aria-live="polite">
          {entries.length === 0 ? (
            <p className="py-10 text-center text-[13px] font-medium text-heading/50">No feedback has been submitted yet.</p>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <p className="text-[13px] font-medium text-heading/50">No feedback matches your search or filters.</p>
              <button type="button" className={GLASS} onClick={() => changeFilters(NO_FILTERS)}>
                Reset Filters
              </button>
            </div>
          ) : (
            <DashboardSwap id={`${current}|${JSON.stringify(filters)}`}>
              <WardenFeedbackList entries={shown} onView={setViewing} />
            </DashboardSwap>
          )}
        </div>
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <button type="button" className={GLASS} disabled={current <= 1} onClick={() => setPage(current - 1)}>
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
              Previous
            </button>
            <span className="px-1 text-[12.5px] font-semibold text-heading/60">
              {current} / {totalPages}
            </span>
            <button type="button" className={GLASS} disabled={current >= totalPages} onClick={() => setPage(current + 1)}>
              Next
              <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
        )}
      </DashboardCard>

      {viewing && (
        <WardenFeedbackModal
          key={viewing}
          id={viewing}
          warden={identity}
          onClose={() => setViewing(null)}
          onDone={(message) => {
            setViewing(null);
            setToast({ id: Date.now(), type: "success", message });
          }}
        />
      )}
      <Toast toast={toast} onDismiss={dismiss} />
    </DashboardReveal>
  );
}
