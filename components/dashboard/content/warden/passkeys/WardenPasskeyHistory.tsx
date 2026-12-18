"use client";

// WardenPasskeyHistory.tsx — global passkey audit & registration history log
// backed by GET /api/passkeys/manage/history.
import { useEffect, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, History } from "lucide-react";

import { Select } from "@/components/ThemedSelect";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import {
  fetchPasskeyApi,
  formatAuditEventLabel,
  formatPasskeyDateTime,
  type HistoryCategory,
  type PasskeyHistoryResponse,
} from "@/lib/passkey/client-types";

const PAGE_SIZE = 15;

const CATEGORY_OPTIONS: Array<{ value: HistoryCategory; label: string }> = [
  { value: "all", label: "All Events" },
  { value: "registration", label: "Registration & Approvals" },
  { value: "revocation", label: "Revocations & Replacements" },
  { value: "attendance", label: "Attendance Verifications" },
];

export function WardenPasskeyHistory({ refreshKey }: { refreshKey: number }) {
  const [category, setCategory] = useState<HistoryCategory>("all");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PasskeyHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams({
        category,
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      const res = await fetchPasskeyApi<PasskeyHistoryResponse>(
        `/api/passkeys/manage/history?${params.toString()}`,
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      setLoading(false);
      if (!res.ok) {
        if (res.code !== "ABORTED") setError(res.message);
        return;
      }
      setData(res.data);
    })();
    return () => controller.abort();
  }, [category, page, refreshKey, retryTick]);

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <DashboardCard
      title="Registration & Audit History"
      subtitle="Chronological log of passkey authorizations, approvals, revocations and checks"
      icon={<History className="h-[18px] w-[18px]" />}
      action={
        <div className="w-full sm:w-56">
          <label htmlFor="passkey-history-category" className="sr-only">
            History category
          </label>
          <Select
            id="passkey-history-category"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as HistoryCategory);
              setPage(1);
            }}
            className="sa-student-action-btn w-full appearance-none rounded-xl border border-slate-200/80 bg-white/80 py-2 pl-3 pr-8 text-[12.5px] font-medium text-heading backdrop-blur-md focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            {CATEGORY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </Select>
        </div>
      }
      headerClassName="flex-col items-stretch sm:flex-row sm:items-center"
      className="sa-dashboard-card sa-dashboard-card--pearl"
      bodyClassName="px-[15px] pb-4 pt-4 sm:px-[19px] sm:pb-5"
    >
      {!data && loading ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-14 animate-pulse rounded-2xl bg-slate-200/60" />
          ))}
        </div>
      ) : error && !data ? (
        <div className="flex flex-col items-center gap-2.5 py-8 text-center">
          <AlertTriangle className="h-5 w-5 text-primary" aria-hidden />
          <p role="alert" className="text-[13px] font-semibold text-heading">
            {error}
          </p>
          <button
            type="button"
            onClick={() => setRetryTick((t) => t + 1)}
            className="btn btn-glass btn-sm"
          >
            Try again
          </button>
        </div>
      ) : data && data.entries.length === 0 ? (
        <p className="py-10 text-center text-[13px] font-medium text-heading/50">
          No audit events recorded for this filter yet.
        </p>
      ) : data ? (
        <div className={loading ? "opacity-60 transition-opacity" : ""}>
          <DashboardSwap id={`${category}|${page}`} ready={!loading}>
            <ul className="flex flex-col gap-2" data-rows>
              {data.entries.map((entry) => (
                <li
                  key={entry.id}
                  className="sa-student-action-btn flex flex-col justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white/80 px-4 py-3 backdrop-blur-md sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-semibold text-heading">
                        {formatAuditEventLabel(entry.event)}
                      </span>
                      {entry.studentName && (
                        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                          {entry.studentName}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[12px] font-medium text-heading/55">
                      {entry.actorName
                        ? `Actor: ${entry.actorName}${entry.actorRole ? ` (${entry.actorRole.replace("_", " ")})` : ""}`
                        : "System event"}
                      {entry.reason ? ` · Reason: ${entry.reason}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-[11.5px] font-semibold text-heading/45">
                    {formatPasskeyDateTime(entry.at) ?? "—"}
                  </span>
                </li>
              ))}
            </ul>
          </DashboardSwap>

          {totalPages > 1 && (
            <div className="mt-4 flex flex-col items-center justify-between gap-3 border-t border-heading/[0.06] pt-4 sm:flex-row">
              <p className="text-[12.5px] font-medium text-heading/50">
                Page {data.page} of {totalPages} ({total} events)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1 || loading}
                  className="btn btn-glass btn-sm"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Previous
                </button>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page >= totalPages || loading}
                  className="btn btn-glass btn-sm"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </DashboardCard>
  );
}
