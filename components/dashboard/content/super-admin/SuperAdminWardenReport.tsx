// SuperAdminWardenReport.tsx — "Warden Report" page (Super Admin sidebar ->
// Reports -> Warden Report): header + breadcrumb, 4 summary cards, Warden
// Directory (search + Hostel Block / Status filters + reset), responsive
// table / cards and pagination. Layout, cards, filters and states follow the
// Student Report page (SuperAdminStudents.tsx).
//
// Connected to MongoDB: the summary cards, the Hostel Block options, the
// search, the Hostel Block / Status filters and the pagination all come from
// GET /api/super-admin/warden-report (Super Admin only). Choosing a filter,
// typing in the search box (debounced), changing the page or pressing Try again
// loads the matching data; nothing on this page is hardcoded. The View and Edit
// buttons open the warden modals (warden-report/WardenViewModal, WardenEditModal);
// a confirmed save refreshes this report and its summary cards.
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  ChevronLeft,
  ChevronRight,
  Search,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from "lucide-react";

import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { WardenReportFilters } from "@/components/dashboard/content/super-admin/warden-report/WardenReportFilters";
import { WardenEditModal } from "@/components/dashboard/content/super-admin/warden-report/WardenEditModal";
import { WardenReportList } from "@/components/dashboard/content/super-admin/warden-report/WardenReportList";
import { WardenReportToast, type ToastMessage } from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { WardenViewModal } from "@/components/dashboard/content/super-admin/warden-report/WardenViewModal";
import {
  DEFAULT_WARDEN_FILTERS,
  WARDEN_PAGE_SIZE,
  wardenFiltersAreActive,
  type WardenReportFilters as Filters,
  type WardenReportResponse,
  type WardenReportRow,
} from "@/lib/super-admin-warden-report";

const GLASS_BUTTON =
  "sa-student-action-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 " +
  "text-[12.5px] font-semibold text-heading/70 backdrop-blur-md transition-all duration-200 " +
  "hover:border-primary/40 hover:bg-white hover:text-heading disabled:cursor-not-allowed disabled:opacity-50 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

function ListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading wardens" className="flex flex-col gap-2.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="sa-student-action-btn flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/80 px-3.5 py-3 backdrop-blur-md"
        >
          <div className="hidden h-3.5 w-6 animate-pulse rounded bg-slate-200/60 md:block" />
          <div className="h-9 w-9 shrink-0 animate-pulse rounded-xl bg-slate-200/70" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="h-3.5 w-40 max-w-full animate-pulse rounded bg-slate-200/70" />
            <div className="h-3 w-56 max-w-full animate-pulse rounded bg-slate-200/50" />
          </div>
          <div className="hidden h-5 w-24 animate-pulse rounded-full bg-slate-200/60 md:block" />
          <div className="hidden h-3.5 w-24 animate-pulse rounded bg-slate-200/50 lg:block" />
        </div>
      ))}
    </div>
  );
}

function StateMessage({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">{icon}</span>
      <div>
        <p className="text-[15px] font-semibold text-heading">{title}</p>
        <p className="mt-1 max-w-sm text-[12.5px] font-medium text-heading/50">{description}</p>
      </div>
      {children}
    </div>
  );
}

export function SuperAdminWardenReport() {
  const [filters, setFilters] = useState<Filters>(DEFAULT_WARDEN_FILTERS);
  const [search, setSearch] = useState(""); // debounced copy of filters.query that is sent to the API
  const [page, setPage] = useState(1);
  const [data, setData] = useState<WardenReportResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isFetching, setIsFetching] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [viewTarget, setViewTarget] = useState<WardenReportRow | null>(null);
  const [editTarget, setEditTarget] = useState<WardenReportRow | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // The search text is sent to the API after a short pause in typing.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(filters.query.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [filters.query]);

  // Load whenever the search, a filter, the page or the reload key changes. Each
  // run aborts the previous request, so a slow older response can never
  // overwrite a newer one.
  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setIsFetching(true);
      setError(null);
      try {
        const params = new URLSearchParams({ page: String(page), limit: String(WARDEN_PAGE_SIZE) });
        if (search) params.set("query", search);
        if (filters.block !== "all") params.set("block", filters.block);
        if (filters.status !== "all") params.set("status", filters.status);

        const res = await fetch(`/api/super-admin/warden-report?${params.toString()}`, {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(
            (body && typeof body.message === "string" && body.message) ||
              "Unable to load the warden report. Please try again."
          );
        }
        const report = body as WardenReportResponse;
        setData(report);
        if (report.page !== page) setPage(report.page); // the server clamps an out-of-range page
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Unable to load the warden report. Please try again.");
      } finally {
        if (!controller.signal.aborted) setIsFetching(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [search, filters.block, filters.status, page, reloadKey]);

  const updateFilters = useCallback((patch: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...patch }));
    if (!("query" in patch)) setPage(1); // a block / status change starts again from the first page
  }, []);
  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_WARDEN_FILTERS);
    setSearch("");
    setPage(1);
  }, []);
  const retry = useCallback(() => setReloadKey((k) => k + 1), []);

  // --- View / Edit ---------------------------------------------------------
  const showToast = useCallback((type: ToastMessage["type"], message: string) => {
    setToast({ id: Date.now(), type, message });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);
  const closeViewModal = useCallback(() => setViewTarget(null), []);
  const closeEditModal = useCallback(() => setEditTarget(null), []);

  // After a confirmed save, reload the report with the current search / filters /
  // page, so the row, the status badge and the summary cards show the saved data
  // without a page reload (the server clamps the page if the list got shorter).
  const handleSaved = useCallback(
    (message: string) => {
      setEditTarget(null);
      showToast("success", message);
      setReloadKey((k) => k + 1);
    },
    [showToast]
  );
  const handleSaveFailed = useCallback((message: string) => showToast("error", message), [showToast]);
  // The warden was deleted after the report loaded: close, explain and refresh the list.
  const handleWardenGone = useCallback(() => {
    setViewTarget(null);
    setEditTarget(null);
    showToast("error", "This warden no longer exists. The report has been refreshed.");
    setReloadKey((k) => k + 1);
  }, [showToast]);

  const active = wardenFiltersAreActive(filters);
  const failed = error !== null;
  const loading = !failed && data === null; // first load: show the skeleton
  const ready = !failed && data !== null;
  const refreshing = ready && isFetching; // later loads keep the current rows, dimmed

  const blockOptions = data?.filterOptions.blocks ?? [];
  const total = data?.total ?? 0;
  const totalPages = data?.totalPages ?? 1;
  const currentPage = data?.page ?? page;
  const pageRows = data?.wardens ?? [];
  const startOffset = (currentPage - 1) * (data?.limit ?? WARDEN_PAGE_SIZE);
  const rangeStart = total === 0 ? 0 : startOffset + 1;
  const rangeEnd = Math.min(startOffset + pageRows.length, total);

  // Summary figures come from the API and cover ALL wardens (not the filtered ones).
  const summary = {
    total: data?.summary.total ?? 0,
    assigned: data?.summary.assigned ?? 0,
    unassigned: data?.summary.unassigned ?? 0,
    blocks: data?.summary.blocksCovered ?? 0,
  };
  const show = (value: number) => (ready ? value : "—");

  const summaryCards = [
    { id: "total", label: "Total Wardens", value: show(summary.total), caption: "registered accounts", Icon: Users },
    { id: "assigned", label: "Assigned Wardens", value: show(summary.assigned), caption: "with a hostel block", Icon: UserCheck },
    { id: "unassigned", label: "Unassigned Wardens", value: show(summary.unassigned), caption: "no block assigned", Icon: UserX },
    { id: "blocks", label: "Hostel Blocks Covered", value: show(summary.blocks), caption: "blocks with a warden", Icon: Building2 },
  ];

  return (
    <DashboardReveal ready={!loading} className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      {/* Page header */}
      <div>
        <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">Warden Report</h1>
        <p className="mt-1 text-[13px] font-medium text-heading/55">View and manage hostel warden information.</p>
        <nav aria-label="Breadcrumb" className="mt-1.5">
          <ol className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <li>
              <Link href="/dashboard/super-admin" className="transition-colors hover:text-primary">
                Dashboard
              </Link>
            </li>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <li aria-current="page" className="text-heading/70">
              Warden Report
            </li>
          </ol>
        </nav>
      </div>

      {/* Summary cards */}
      <div data-reveal-group className="grid grid-cols-2 gap-3.5 xl:grid-cols-4 xl:gap-4">
        {summaryCards.map(({ id, label, value, caption, Icon }) => (
          <div
            key={id}
            className="group relative flex flex-col justify-between overflow-hidden rounded-[22px] sa-dashboard-card sa-dashboard-card--stat border border-white/60 bg-white/70 p-4 backdrop-blur-[20px] transition-all duration-300 ease-out hover:-translate-y-1 hover:border-white hover:shadow-xl xl:p-5"
          >
            <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-primary/10 blur-xl transition-all duration-500 group-hover:scale-150 group-hover:bg-primary/15" />
            <div className="relative z-10 flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45 xl:text-[11.5px]">{label}</p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <p data-count className="relative z-10 mt-3 text-2xl font-bold tracking-tight text-heading xl:text-[28px]">{value}</p>
            <p className="relative z-10 mt-2 truncate text-[12px] font-medium text-heading/50">{caption}</p>
          </div>
        ))}
      </div>

      {/* Warden Directory */}
      <DashboardCard
        title="Warden Directory"
        subtitle={
          ready
            ? `Showing ${total} of ${summary.total} ${summary.total === 1 ? "warden" : "wardens"}`
            : failed
              ? "Unable to load wardens"
              : "Loading wardens"
        }
        icon={<ShieldCheck className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="px-[15px] pb-4 pt-4 sm:px-[19px] sm:pb-5"
      >
        <div className="flex flex-col gap-4">
          <WardenReportFilters
            filters={filters}
            blocks={blockOptions}
            active={active}
            onChange={updateFilters}
            onReset={resetFilters}
          />

          <div aria-live="polite" className={refreshing ? "opacity-60 transition-opacity" : "transition-opacity"}>
            {loading ? (
              <ListSkeleton />
            ) : failed ? (
              <StateMessage
                icon={<AlertTriangle className="h-5 w-5" />}
                title="Couldn't load wardens"
                description={error ?? "Something went wrong while loading the warden report. Please try again."}
              >
                <button type="button" onClick={retry} className={GLASS_BUTTON}>
                  Try again
                </button>
              </StateMessage>
            ) : summary.total === 0 ? (
              <StateMessage
                icon={<ShieldCheck className="h-5 w-5" />}
                title="No wardens registered yet"
                description="Warden accounts will appear here once they are created."
              />
            ) : total === 0 ? (
              <StateMessage
                icon={<Search className="h-5 w-5" />}
                title="No wardens match your search"
                description="Try a different name or email, or reset the filters."
              >
                {active && (
                  <button type="button" onClick={resetFilters} className={GLASS_BUTTON}>
                    Reset filters
                  </button>
                )}
              </StateMessage>
            ) : (
              <div>
                <DashboardSwap id={`${currentPage}|${search}|${JSON.stringify(filters)}`} ready={!refreshing}>
                <WardenReportList
                  wardens={pageRows}
                  startIndex={startOffset + 1}
                  onView={setViewTarget}
                  onEdit={setEditTarget}
                />
                </DashboardSwap>

                <div className="mt-4 flex flex-col items-center justify-between gap-3 border-t border-heading/[0.06] pt-4 sm:flex-row">
                  <p className="text-[12.5px] font-medium text-heading/50">
                    Showing {rangeStart}–{rangeEnd} of {total}
                  </p>
                  {totalPages > 1 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPage(Math.max(1, currentPage - 1))}
                        disabled={currentPage <= 1}
                        className={GLASS_BUTTON}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Previous
                      </button>
                      <span className="px-1 text-[12.5px] font-semibold text-heading/60">
                        {currentPage} / {totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
                        disabled={currentPage >= totalPages}
                        className={GLASS_BUTTON}
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </DashboardCard>

      {viewTarget && (
        <WardenViewModal
          wardenId={viewTarget.id}
          wardenName={viewTarget.fullName}
          onClose={closeViewModal}
          onNotFound={handleWardenGone}
        />
      )}
      {editTarget && (
        <WardenEditModal
          wardenId={editTarget.id}
          wardenName={editTarget.fullName}
          onClose={closeEditModal}
          onSaved={handleSaved}
          onFailed={handleSaveFailed}
          onNotFound={handleWardenGone}
        />
      )}
      <WardenReportToast toast={toast} onDismiss={dismissToast} />
    </DashboardReveal>
  );
}
