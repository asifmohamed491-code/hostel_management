"use client";

// Warden Open Requests and History. Both read the ONE global list from the API:
// a Warden sees every request from every block, whoever created it.
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, ClipboardList, Clock, History, Hourglass, Wrench } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { GLASS, PageHeader } from "@/components/dashboard/content/maintenance/MaintenanceParts";
import { NO_FILTERS, RequestFilters, type Filters } from "@/components/dashboard/content/maintenance/RequestFilters";
import { RequestList } from "@/components/dashboard/content/maintenance/RequestList";
import { WardenRequestModal } from "@/components/dashboard/content/maintenance/WardenRequestModal";
import { ListSkeleton, LoadError } from "@/components/dashboard/content/rules/RulesParts";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { useMaintenanceBlocks, useWardenMaintenance } from "@/hooks/useMaintenance";
import { FINAL_STATUSES, HOSTEL_WIDE, OPEN_STATUSES } from "@/lib/maintenance";

export function WardenMaintenance({ variant }: { variant: "open" | "history" }) {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [search, setSearch] = useState(""); // debounced copy of filters.query
  const [page, setPage] = useState(1);
  const { data, ready, error, reload } = useWardenMaintenance(variant, { ...filters, query: search }, page);
  const knownBlocks = useMaintenanceBlocks();
  const [viewing, setViewing] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const dismiss = useCallback(() => setToast(null), []);
  const open = variant === "open";

  useEffect(() => {
    const timer = setTimeout(() => setSearch(filters.query.trim()), 300);
    return () => clearTimeout(timer);
  }, [filters.query]);

  useEffect(() => {
    // The server clamps an out-of-range page. Only trust a response for the current request:
    // right after clicking Next, `data` is still the previous page.
    if (data && ready && data.page !== page) setPage(data.page);
  }, [data, ready, page]);

  const blocks = useMemo(() => [...(knownBlocks ?? []), HOSTEL_WIDE], [knownBlocks]);

  function changeFilters(next: Filters) {
    setFilters(next);
    setPage(1);
  }

  if (!data) {
    return (
      <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
        {error ? <LoadError message={error} onRetry={reload} /> : <ListSkeleton />}
      </div>
    );
  }

  const { summary } = data;
  const cards = open
    ? [
        { label: "Total Open Requests", value: summary.submitted + summary.in_progress, caption: "submitted or in progress", Icon: ClipboardList },
        { label: "Submitted", value: summary.submitted, caption: "not started", Icon: Hourglass },
        { label: "In Progress", value: summary.in_progress, caption: "being worked on", Icon: Clock },
        { label: "Urgent Requests", value: summary.urgent, caption: "need attention", Icon: AlertTriangle },
      ]
    : [
        { label: "Total in History", value: summary.resolved + summary.rejected + summary.cancelled, caption: "closed requests", Icon: History },
        { label: "Resolved", value: summary.resolved, caption: "completed", Icon: ClipboardList },
        { label: "Rejected", value: summary.rejected, caption: "not accepted", Icon: AlertTriangle },
        { label: "Cancelled", value: summary.cancelled, caption: "cancelled by students", Icon: Hourglass },
      ];
  const poolSize = cards[0]!.value;

  return (
    <DashboardReveal className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader
        home="/dashboard/warden"
        title={open ? "Open Requests" : "Maintenance History"}
        subtitle={open ? "Manage maintenance requests from every hostel block." : "Resolved, rejected and cancelled maintenance requests."}
        crumb={open ? "Open Requests" : "History"}
      />
      {error && <LoadError message={error} onRetry={reload} />}

      <div data-reveal-group className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        {cards.map(({ label, value, caption, Icon }) => (
          <div key={label} className="sa-dashboard-card sa-dashboard-card--stat rounded-[22px] border border-white/60 bg-white/70 p-4 backdrop-blur-[20px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <p data-count className="mt-2 text-2xl font-bold text-heading">{value}</p>
            <p className="text-[12px] font-medium text-heading/50">{caption}</p>
          </div>
        ))}
      </div>

      <DashboardCard
        title={open ? "Maintenance Requests" : "Closed Requests"}
        subtitle={`Showing ${data.requests.length} of ${data.total}`}
        icon={<Wrench className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="flex flex-col gap-4 px-[15px] py-4 sm:px-[19px] sm:py-5"
      >
        <RequestFilters filters={filters} onChange={changeFilters} blocks={blocks} statuses={open ? OPEN_STATUSES : FINAL_STATUSES} variant={variant} />
        <div aria-live="polite">
        <DashboardSwap id={`${data.page}|${JSON.stringify({ ...filters, query: search })}`} ready={ready} className={ready ? "" : "opacity-60 transition-opacity"}>
          {poolSize === 0 ? (
            <p className="py-10 text-center text-[13px] font-medium text-heading/50">{open ? "No open maintenance requests." : "No closed requests yet."}</p>
          ) : data.requests.length === 0 ? (
            <p className="py-10 text-center text-[13px] font-medium text-heading/50">No requests match your search or filters.</p>
          ) : (
            <RequestList requests={data.requests} variant={variant} onView={setViewing} />
          )}
        </DashboardSwap>
        </div>
        {data.totalPages > 1 && (
          <div className="flex items-center justify-center gap-2">
            <button type="button" className={GLASS} disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>
              <ChevronLeft className="h-3.5 w-3.5" />
              Previous
            </button>
            <span className="px-1 text-[12.5px] font-semibold text-heading/60">
              {data.page} / {data.totalPages}
            </span>
            <button type="button" className={GLASS} disabled={data.page >= data.totalPages} onClick={() => setPage(data.page + 1)}>
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </DashboardCard>

      {viewing && (
        <WardenRequestModal
          requestId={viewing}
          readOnly={!open}
          onClose={() => setViewing(null)}
          onDone={(message) => {
            setViewing(null);
            reload();
            setToast({ id: Date.now(), type: "success", message });
          }}
        />
      )}
      <Toast toast={toast} onDismiss={dismiss} />
    </DashboardReveal>
  );
}
