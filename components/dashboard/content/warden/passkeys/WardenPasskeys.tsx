"use client";

// WardenPasskeys.tsx — Warden Passkey Management Dashboard (/dashboard/warden/passkeys).
// Shows 4 overview KPI cards, searchable & filterable student passkey table
// (responsive desktop table + mobile/tablet cards), confirmation modals for every
// Stage 2 action, and global/per-student registration & audit history.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  KeyRound,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShieldOff,
  Users,
  X,
  XCircle,
} from "lucide-react";

import { Select } from "@/components/ThemedSelect";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { StudentAvatar } from "@/components/dashboard/content/super-admin/students/StudentBadges";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import {
  AuthorizationOpenBadge,
  BackupEligibilityBadge,
  PasskeyStatusBadge,
} from "@/components/dashboard/content/warden/passkeys/PasskeyStatusBadge";
import { WardenPasskeyHistory } from "@/components/dashboard/content/warden/passkeys/WardenPasskeyHistory";
import {
  ApproveCredentialModal,
  AuthorizePasskeyModal,
  CancelAuthorizationModal,
  CredentialReasonModal,
  ReplaceDeviceModal,
  StudentPasskeyDetailModal,
} from "@/components/dashboard/content/warden/passkeys/WardenPasskeyModals";
import {
  fetchPasskeyApi,
  formatPasskeyDate,
  formatPasskeyDateTime,
  resolveDisplayCredential,
  resolveRowStatus,
  type CredentialView,
  type OverviewFilter,
  type PasskeyOverviewResponse,
  type WardenStudentPasskeyRow,
} from "@/lib/passkey/client-types";
import { cn } from "@/lib/cn";

const PAGE_SIZE = 10;
const SEARCH_DEBOUNCE_MS = 300;
const FOCUS_REFETCH_MIN_MS = 5000;

const SELECT_CLASS =
  "sa-student-action-btn w-full appearance-none rounded-xl border border-slate-200/80 bg-white/80 py-2 pl-3 pr-8 text-[12.5px] font-medium text-heading " +
  "backdrop-blur-md focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30";

const CELL =
  "sa-student-action-btn border-y border-slate-200/80 bg-white/80 px-3.5 py-3 text-[12.5px] font-medium text-heading/75 transition-colors group-hover:bg-white";

const FILTER_OPTIONS: Array<{ value: OverviewFilter; label: string }> = [
  { value: "all", label: "All Students" },
  { value: "approved", label: "Approved" },
  { value: "pending", label: "Pending Approval" },
  { value: "not_enrolled", label: "Not Registered" },
  { value: "authorized", label: "Registration Authorized" },
  { value: "rejected", label: "Rejected" },
  { value: "revoked", label: "Revoked" },
];

type ActiveModal =
  | { kind: "authorize"; student: WardenStudentPasskeyRow }
  | { kind: "replace"; student: WardenStudentPasskeyRow }
  | { kind: "approve"; student: WardenStudentPasskeyRow; credential: CredentialView }
  | { kind: "reject"; student: WardenStudentPasskeyRow; credential: CredentialView }
  | { kind: "revoke"; student: WardenStudentPasskeyRow; credential: CredentialView }
  | { kind: "cancel-auth"; student: WardenStudentPasskeyRow }
  | { kind: "detail"; student: WardenStudentPasskeyRow };

function ListSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading passkey records" className="flex flex-col gap-2.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="sa-student-action-btn flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/80 px-3.5 py-3 backdrop-blur-md"
        >
          <div className="h-9 w-9 shrink-0 animate-pulse rounded-xl bg-slate-200/70" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="h-3.5 w-40 max-w-full animate-pulse rounded bg-slate-200/70" />
            <div className="h-3 w-56 max-w-full animate-pulse rounded bg-slate-200/50" />
          </div>
          <div className="hidden h-5 w-24 animate-pulse rounded-full bg-slate-200/60 md:block" />
          <div className="hidden h-8 w-28 animate-pulse rounded-xl bg-slate-200/50 lg:block" />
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
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        {icon}
      </span>
      <div>
        <p className="text-[15px] font-semibold text-heading">{title}</p>
        <p className="mt-1 max-w-sm text-[12.5px] font-medium text-heading/50">{description}</p>
      </div>
      {children}
    </div>
  );
}

function RowActions({
  row,
  onAction,
}: {
  row: WardenStudentPasskeyRow;
  onAction: (modal: ActiveModal) => void;
}) {
  const activeCred = row.passkey.status !== "none" ? row.passkey : null;

  return (
    <div className="flex flex-wrap items-center justify-end gap-1.5">
      {!activeCred && !row.registrationOpen && (
        <button
          type="button"
          onClick={() => onAction({ kind: "authorize", student: row })}
          aria-label={`Authorize passkey registration for ${row.fullName}`}
          className="btn btn-primary btn-sm"
        >
          <KeyRound className="h-3.5 w-3.5" />
          Authorize
        </button>
      )}

      {!activeCred && row.registrationOpen && (
        <button
          type="button"
          onClick={() => onAction({ kind: "cancel-auth", student: row })}
          aria-label={`Cancel registration authorization for ${row.fullName}`}
          className="btn btn-glass btn-sm text-rose-600 hover:border-rose-300 hover:text-rose-700"
        >
          <XCircle className="h-3.5 w-3.5" />
          Cancel Auth
        </button>
      )}

      {activeCred && activeCred.status === "pending_approval" && (
        <>
          <button
            type="button"
            onClick={() => onAction({ kind: "approve", student: row, credential: activeCred })}
            aria-label={`Approve passkey for ${row.fullName}`}
            className="btn btn-primary btn-sm"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Approve
          </button>
          <button
            type="button"
            onClick={() => onAction({ kind: "reject", student: row, credential: activeCred })}
            aria-label={`Reject passkey for ${row.fullName}`}
            className="btn btn-glass btn-sm text-rose-600 hover:border-rose-300 hover:text-rose-700"
          >
            <XCircle className="h-3.5 w-3.5" />
            Reject
          </button>
        </>
      )}

      {activeCred && activeCred.status === "approved" && (
        <>
          <button
            type="button"
            onClick={() => onAction({ kind: "replace", student: row })}
            aria-label={`Authorize device replacement for ${row.fullName}`}
            className="btn btn-soft btn-sm"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Replace
          </button>
          <button
            type="button"
            onClick={() => onAction({ kind: "revoke", student: row, credential: activeCred })}
            aria-label={`Revoke passkey for ${row.fullName}`}
            className="btn btn-glass btn-sm text-rose-600 hover:border-rose-300 hover:text-rose-700"
          >
            <ShieldOff className="h-3.5 w-3.5" />
            Revoke
          </button>
        </>
      )}

      <button
        type="button"
        onClick={() => onAction({ kind: "detail", student: row })}
        aria-label={`View registration history for ${row.fullName}`}
        className="btn btn-glass btn-sm"
      >
        <History className="h-3.5 w-3.5" />
        History
      </button>
    </div>
  );
}

export function WardenPasskeys() {
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [filter, setFilter] = useState<OverviewFilter>("all");
  const [page, setPage] = useState(1);
  const [showGlobalHistory, setShowGlobalHistory] = useState(false);

  const [data, setData] = useState<PasskeyOverviewResponse | null>(null);
  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [activeModal, setActiveModal] = useState<ActiveModal | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const lastFetchedAt = useRef(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAppliedQuery(query.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      setIsFetching(true);
      setError(null);
      const params = new URLSearchParams({
        filter,
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (appliedQuery) params.set("q", appliedQuery);

      const res = await fetchPasskeyApi<PasskeyOverviewResponse>(
        `/api/passkeys/manage/students?${params.toString()}`,
        { signal: controller.signal }
      );

      if (controller.signal.aborted) return;
      setIsFetching(false);

      if (!res.ok) {
        if (res.code !== "ABORTED") setError(res.message);
        return;
      }

      setData(res.data);
      lastFetchedAt.current = Date.now();
    })();
    return () => controller.abort();
  }, [appliedQuery, filter, page, reloadKey]);

  useEffect(() => {
    function onFocus() {
      if (Date.now() - lastFetchedAt.current > FOCUS_REFETCH_MIN_MS) {
        setReloadKey((k) => k + 1);
      }
    }
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  useEffect(() => {
    if (data && data.students.length === 0 && total > 0 && page > totalPages) {
      setPage(totalPages);
    }
  }, [data, page, total, totalPages]);

  const notify = useCallback((type: "success" | "error", message: string) => {
    setToast({ id: Date.now(), type, message });
  }, []);
  const dismissToast = useCallback(() => setToast(null), []);
  const triggerReload = useCallback(() => setReloadKey((k) => k + 1), []);

  const resetFilters = useCallback(() => {
    setQuery("");
    setAppliedQuery("");
    setFilter("all");
    setPage(1);
  }, []);

  const filtersActive = query.trim().length > 0 || filter !== "all";
  const summary = data?.summary;
  const availability = data?.availability ?? null;
  const showStat = (val?: number) => (summary ? val ?? 0 : "—");

  const summaryCards: Array<{
    id: string;
    label: string;
    value: number | string;
    caption: string;
    targetFilter: OverviewFilter;
    Icon: typeof ShieldCheck;
  }> = [
    {
      id: "approved",
      label: "Approved Passkeys",
      value: showStat(summary?.approved),
      caption: "students ready for attendance",
      targetFilter: "approved",
      Icon: ShieldCheck,
    },
    {
      id: "pending",
      label: "Pending Registrations",
      value: showStat(summary?.pending),
      caption: "awaiting warden approval",
      targetFilter: "pending",
      Icon: Clock,
    },
    {
      id: "not-enrolled",
      label: "Without Passkeys",
      value: showStat(summary?.notEnrolled),
      caption: "students not yet enrolled",
      targetFilter: "not_enrolled",
      Icon: Users,
    },
    {
      id: "revoked",
      label: "Revoked Credentials",
      value: showStat(summary?.revoked),
      caption: "deactivated or replaced devices",
      targetFilter: "revoked",
      Icon: ShieldOff,
    },
  ];

  const rangeStart = total === 0 ? 0 : ((data?.page ?? 1) - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min((data?.page ?? 1) * PAGE_SIZE, total);

  return (
    <DashboardReveal
      ready={data !== null || error !== null}
      className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5"
    >
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">
            Passkey Management
          </h1>
          <p className="mt-1 text-[13px] font-medium text-heading/55">
            Authorize student device registrations, review pending passkeys and manage replacements.
          </p>
          <nav aria-label="Breadcrumb" className="mt-1.5">
            <ol className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
              <li>
                <Link href="/dashboard/warden" className="transition-colors hover:text-primary">
                  Dashboard
                </Link>
              </li>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <li aria-current="page" className="text-heading/70">
                Passkeys
              </li>
            </ol>
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availability && (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-semibold ring-1 ring-inset",
                availability.available
                  ? "bg-emerald-50 text-emerald-700 ring-emerald-200/70"
                  : "bg-amber-50 text-amber-800 ring-amber-200/80"
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  availability.available ? "bg-emerald-500" : "bg-amber-500"
                )}
                aria-hidden
              />
              {availability.available
                ? `Passkeys Ready · Enforcement: ${
                    availability.enforcement === "all"
                      ? "All Students"
                      : availability.enforcement === "enrolled"
                        ? "Enrolled Only"
                        : "Off"
                  }`
                : "Passkeys Not Configured"}
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowGlobalHistory((v) => !v)}
            className={cn("btn", showGlobalHistory ? "btn-primary" : "btn-glass")}
          >
            <History className="h-4 w-4" />
            {showGlobalHistory ? "Hide Registration History" : "View Registration History"}
          </button>
        </div>
      </div>

      {availability && !availability.available && (
        <div
          role="alert"
          className="sa-dashboard-card flex items-start gap-3 rounded-[20px] border border-amber-200/90 bg-amber-50/85 p-4 text-amber-900 backdrop-blur-[20px]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden />
          <div className="min-w-0 flex-1 text-[12.5px]">
            <p className="font-bold">WebAuthn Passkey Configuration Required</p>
            <p className="mt-0.5 font-medium text-amber-800">
              {availability.message ||
                "Passkeys are not configured on the server. Set WEBAUTHN_RP_ID and WEBAUTHN_ORIGIN and restart the app."}
            </p>
          </div>
        </div>
      )}

      {availability && availability.available && availability.enforcement === "off" && (summary?.approved ?? 0) > 0 && (
        <div
          role="status"
          className="sa-dashboard-card flex items-start gap-3 rounded-[20px] border border-amber-200/90 bg-amber-50/85 p-4 text-amber-900 backdrop-blur-[20px]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" aria-hidden />
          <div className="min-w-0 flex-1 text-[12.5px]">
            <p className="font-bold">Passkey Attendance Enforcement is Off</p>
            <p className="mt-0.5 font-medium text-amber-800">
              Students already have approved passkeys, but <code className="font-mono">PASSKEY_ENFORCEMENT</code> on this server is <code className="font-mono">off</code>. Set <code className="font-mono">PASSKEY_ENFORCEMENT=enrolled</code> (or <code className="font-mono">all</code>) in environment variables and redeploy/restart to require passkey verification during attendance.
            </p>
          </div>
        </div>
      )}

      {/* Overview KPI Cards */}
      <div data-reveal-group className="grid grid-cols-2 gap-3.5 xl:grid-cols-4 xl:gap-4">
        {summaryCards.map(({ id, label, value, caption, targetFilter, Icon }) => {
          const isSelected = filter === targetFilter;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                setFilter(isSelected ? "all" : targetFilter);
                setPage(1);
              }}
              className={cn(
                "group relative flex flex-col justify-between overflow-hidden rounded-[22px] sa-dashboard-card sa-dashboard-card--stat border p-4 text-left backdrop-blur-[20px] transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-xl xl:p-5",
                isSelected ? "border-primary/45 ring-2 ring-primary/20" : "border-white/60 hover:border-white"
              )}
            >
              <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-primary/10 blur-xl transition-all duration-500 group-hover:scale-150 group-hover:bg-primary/15" />
              <div className="relative z-10 flex w-full items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45 xl:text-[11.5px]">
                  {label}
                </p>
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Icon className="h-4 w-4" aria-hidden />
                </span>
              </div>
              <p data-count className="relative z-10 mt-3 text-2xl font-bold tracking-tight text-heading xl:text-[28px]">
                {value}
              </p>
              <p className="relative z-10 mt-2 truncate text-[12px] font-medium text-heading/50">
                {caption}
              </p>
            </button>
          );
        })}
      </div>

      {/* Global Registration & Audit History (toggled) */}
      {showGlobalHistory && <WardenPasskeyHistory refreshKey={reloadKey} />}

      {/* Student Passkey Table Card */}
      <DashboardCard
        title="Student Passkey Directory"
        subtitle={
          data
            ? `Showing ${data.total} of ${data.summary.totalStudents} ${
                data.summary.totalStudents === 1 ? "student" : "students"
              }`
            : "Loading student passkey records"
        }
        icon={<KeyRound className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="px-[15px] pb-4 pt-4 sm:px-[19px] sm:pb-5"
      >
        <div className="flex flex-col gap-4">
          {/* Search + Filter Bar */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
            <label className="relative block flex-1">
              <span className="sr-only">Search students</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by student name, ID or email"
                maxLength={100}
                className="sa-student-action-btn w-full rounded-xl border border-slate-200/80 bg-white/80 py-2.5 pl-9 pr-9 text-[12.5px] font-medium text-heading backdrop-blur-md placeholder:text-heading/40 sm:text-[13px] focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30 [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-heading/40 transition-colors hover:bg-primary/10 hover:text-primary"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>

            <div className="flex items-end gap-2.5">
              <div className="min-w-[190px] flex-1 sm:flex-none">
                <label
                  htmlFor="passkey-status-filter"
                  className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-heading/45"
                >
                  Passkey Status
                </label>
                <Select
                  id="passkey-status-filter"
                  value={filter}
                  onChange={(e) => {
                    setFilter(e.target.value as OverviewFilter);
                    setPage(1);
                  }}
                  className={SELECT_CLASS}
                >
                  {FILTER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </div>

              <button
                type="button"
                onClick={resetFilters}
                disabled={!filtersActive}
                className="btn btn-glass btn-sm"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </div>

          {/* Directory Body */}
          <div aria-live="polite">
            {!data && !error ? (
              <ListSkeleton />
            ) : error && !data ? (
              <StateMessage
                icon={<AlertTriangle className="h-5 w-5" />}
                title="Couldn't load passkey records"
                description={error}
              >
                <button type="button" onClick={triggerReload} className="btn btn-glass btn-sm">
                  Try again
                </button>
              </StateMessage>
            ) : data && data.summary.totalStudents === 0 ? (
              <StateMessage
                icon={<Users className="h-5 w-5" />}
                title="No students registered yet"
                description="Student accounts will appear here once they are created."
              />
            ) : data && data.total === 0 ? (
              <StateMessage
                icon={<Search className="h-5 w-5" />}
                title="No students match your filter"
                description="Try adjusting your search query or status filter."
              >
                {filtersActive && (
                  <button type="button" onClick={resetFilters} className="btn btn-glass btn-sm">
                    Reset filters
                  </button>
                )}
              </StateMessage>
            ) : data ? (
              <div className={isFetching ? "opacity-60 transition-opacity duration-200" : "transition-opacity duration-200"}>
                {error && (
                  <p
                    role="alert"
                    className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-red-200/70 bg-red-50/70 px-3.5 py-2.5 text-[12.5px] font-medium text-red-600"
                  >
                    {error}
                    <button
                      type="button"
                      onClick={triggerReload}
                      className="font-semibold underline underline-offset-2"
                    >
                      Try again
                    </button>
                  </p>
                )}

                <DashboardSwap id={`${page}|${appliedQuery}|${filter}`} ready={!isFetching}>
                  {/* Desktop Table (xl and up) */}
                  <div className="oasys-scrollbar hidden overflow-x-auto xl:block">
                    <table className="w-full min-w-[1040px] border-separate border-spacing-y-2 text-left">
                      <thead>
                        <tr className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">
                          <th scope="col" className="whitespace-nowrap px-3.5 pb-1 font-semibold">
                            Student ID
                          </th>
                          <th scope="col" className="whitespace-nowrap px-3.5 pb-1 font-semibold">
                            Student Name
                          </th>
                          <th scope="col" className="whitespace-nowrap px-3.5 pb-1 font-semibold">
                            Passkey Status
                          </th>
                          <th scope="col" className="whitespace-nowrap px-3.5 pb-1 font-semibold">
                            Registration Date
                          </th>
                          <th scope="col" className="whitespace-nowrap px-3.5 pb-1 font-semibold">
                            Backup Eligibility
                          </th>
                          <th scope="col" className="whitespace-nowrap px-3.5 pb-1 font-semibold">
                            Last Authentication
                          </th>
                          <th scope="col" className="px-3.5 pb-1 text-right font-semibold">
                            Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody data-rows>
                        {data.students.map((row) => {
                          const displayStatus = resolveRowStatus(row);
                          const displayCred = resolveDisplayCredential(row);

                          return (
                            <tr key={row.id} className="group">
                              <td className={`${CELL} rounded-l-2xl border-l whitespace-nowrap font-semibold text-heading`}>
                                {row.registerNumber || <span className="text-heading/35">—</span>}
                              </td>
                              <td className={CELL}>
                                <div className="flex min-w-0 items-center gap-3">
                                  <StudentAvatar name={row.fullName} />
                                  <div className="min-w-0">
                                    <p className="truncate text-[13px] font-semibold text-heading">
                                      {row.fullName}
                                    </p>
                                    <p className="truncate text-[11.5px] font-medium text-heading/50">
                                      {row.email}
                                      {row.roomNumber ? ` · ${row.hostelBlock ?? ""} ${row.roomNumber}`.trim() : ""}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className={CELL}>
                                <div className="flex flex-col items-start gap-1">
                                  <PasskeyStatusBadge status={displayStatus} />
                                  {row.registrationOpen && (
                                    <AuthorizationOpenBadge purpose={row.authorizationPurpose} />
                                  )}
                                </div>
                              </td>
                              <td className={`${CELL} whitespace-nowrap`}>
                                {displayCred?.registeredAt
                                  ? formatPasskeyDate(displayCred.registeredAt) ?? "—"
                                  : <span className="text-heading/35">—</span>}
                              </td>
                              <td className={CELL}>
                                <BackupEligibilityBadge credential={displayCred} />
                              </td>
                              <td className={`${CELL} whitespace-nowrap`}>
                                {displayCred?.lastUsedAt
                                  ? formatPasskeyDateTime(displayCred.lastUsedAt) ?? "—"
                                  : <span className="text-heading/35">—</span>}
                              </td>
                              <td className={`${CELL} rounded-r-2xl border-r text-right`}>
                                <RowActions row={row} onAction={setActiveModal} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile & Tablet Cards (below xl) */}
                  <ul data-rows className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:hidden">
                    {data.students.map((row) => {
                      const displayStatus = resolveRowStatus(row);
                      const displayCred = resolveDisplayCredential(row);

                      return (
                        <li
                          key={row.id}
                          className="sa-student-action-btn flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-3.5 backdrop-blur-md"
                        >
                          <div className="flex items-start gap-3">
                            <StudentAvatar name={row.fullName} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13.5px] font-semibold text-heading">
                                {row.fullName}
                              </p>
                              <p className="truncate text-[12px] font-medium text-heading/50">
                                {row.registerNumber ? `${row.registerNumber} · ` : ""}
                                {row.email}
                              </p>
                            </div>
                            <PasskeyStatusBadge status={displayStatus} />
                          </div>

                          {row.registrationOpen && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/[0.05] px-3 py-1.5 text-[11.5px]">
                              <AuthorizationOpenBadge purpose={row.authorizationPurpose} />
                              <span className="font-medium text-primary">
                                Expires {formatPasskeyDateTime(row.authorizationExpiresAt) ?? "soon"}
                              </span>
                            </div>
                          )}

                          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-heading/[0.06] pt-3 text-[12px]">
                            <div className="min-w-0">
                              <dt className="font-medium text-heading/45">Registration Date</dt>
                              <dd className="mt-0.5 truncate font-semibold text-heading/80">
                                {displayCred?.registeredAt
                                  ? formatPasskeyDate(displayCred.registeredAt) ?? "—"
                                  : "—"}
                              </dd>
                            </div>
                            <div className="min-w-0">
                              <dt className="font-medium text-heading/45">Backup Eligibility</dt>
                              <dd className="mt-0.5">
                                <BackupEligibilityBadge credential={displayCred} />
                              </dd>
                            </div>
                            <div className="col-span-2 min-w-0">
                              <dt className="font-medium text-heading/45">Last Authentication</dt>
                              <dd className="mt-0.5 truncate font-semibold text-heading/80">
                                {displayCred?.lastUsedAt
                                  ? formatPasskeyDateTime(displayCred.lastUsedAt) ?? "—"
                                  : "Not used yet"}
                              </dd>
                            </div>
                          </dl>

                          <div className="border-t border-heading/[0.06] pt-3">
                            <RowActions row={row} onAction={setActiveModal} />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </DashboardSwap>

                {/* Pagination */}
                <div className="mt-4 flex flex-col items-center justify-between gap-3 border-t border-heading/[0.06] pt-4 sm:flex-row">
                  <p className="text-[12.5px] font-medium text-heading/50">
                    Showing {rangeStart}–{rangeEnd} of {total}
                  </p>
                  {totalPages > 1 && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        disabled={page <= 1 || isFetching}
                        className="btn btn-glass btn-sm"
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Previous
                      </button>
                      <span className="px-1 text-[12.5px] font-semibold text-heading/60">
                        {data.page} / {totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        disabled={page >= totalPages || isFetching}
                        className="btn btn-glass btn-sm"
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </DashboardCard>

      {/* Modals */}
      {activeModal?.kind === "authorize" && (
        <AuthorizePasskeyModal
          student={activeModal.student}
          availability={availability}
          onClose={() => setActiveModal(null)}
          onSuccess={triggerReload}
          notify={notify}
        />
      )}
      {activeModal?.kind === "replace" && (
        <ReplaceDeviceModal
          student={activeModal.student}
          availability={availability}
          onClose={() => setActiveModal(null)}
          onSuccess={triggerReload}
          notify={notify}
        />
      )}
      {activeModal?.kind === "approve" && (
        <ApproveCredentialModal
          student={activeModal.student}
          credential={activeModal.credential}
          onClose={() => setActiveModal(null)}
          onSuccess={triggerReload}
          notify={notify}
        />
      )}
      {(activeModal?.kind === "reject" || activeModal?.kind === "revoke") && (
        <CredentialReasonModal
          mode={activeModal.kind}
          student={activeModal.student}
          credential={activeModal.credential}
          onClose={() => setActiveModal(null)}
          onSuccess={triggerReload}
          notify={notify}
        />
      )}
      {activeModal?.kind === "cancel-auth" && (
        <CancelAuthorizationModal
          student={activeModal.student}
          onClose={() => setActiveModal(null)}
          onSuccess={triggerReload}
          notify={notify}
        />
      )}
      {activeModal?.kind === "detail" && (
        <StudentPasskeyDetailModal
          student={activeModal.student}
          onClose={() => setActiveModal(null)}
        />
      )}

      <Toast toast={toast} onDismiss={dismissToast} />
    </DashboardReveal>
  );
}
