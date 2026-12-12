"use client";

// Warden Open Requests and History. Both read the ONE global list: a Warden sees
// every request from every block, whoever created it.
import { useCallback, useMemo, useState } from "react";
import { AlertTriangle, ClipboardList, Clock, Hourglass, History, Wrench } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { PageHeader } from "@/components/dashboard/content/maintenance/MaintenanceParts";
import { NO_FILTERS, RequestFilters, type Filters } from "@/components/dashboard/content/maintenance/RequestFilters";
import { RequestList } from "@/components/dashboard/content/maintenance/RequestList";
import { WardenRequestModal } from "@/components/dashboard/content/maintenance/WardenRequestModal";
import { ListSkeleton } from "@/components/dashboard/content/rules/RulesParts";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useMaintenance } from "@/hooks/useMaintenance";
import { toKey } from "@/lib/food-menu";
import { FINAL_STATUSES, HOSTEL_WIDE, OPEN_STATUSES, PREVIEW_BLOCKS, isOpen, type MaintRequest } from "@/lib/maintenance";

export function WardenMaintenance({ variant }: { variant: "open" | "history" }) {
  const { requests } = useMaintenance();
  const { user } = useCurrentUser();
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [viewing, setViewing] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const dismiss = useCallback(() => setToast(null), []);
  const open = variant === "open";

  const blocks = useMemo(() => {
    const all = new Set([...PREVIEW_BLOCKS, ...(requests ?? []).map((r) => r.block)]);
    all.delete(HOSTEL_WIDE);
    return [...[...all].sort(), HOSTEL_WIDE];
  }, [requests]);

  if (!requests || !user) {
    return (
      <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
        <ListSkeleton />
      </div>
    );
  }

  const pool = requests.filter((r) => (open ? isOpen(r.status) : FINAL_STATUSES.includes(r.status)));
  const needle = filters.query.trim().toLowerCase();
  const matches = (r: MaintRequest) =>
    (!needle ||
      [r.id, r.title, r.createdBy.name, r.room ?? "", r.createdBy.registerNumber ?? ""].some((v) => v.toLowerCase().includes(needle))) &&
    (filters.category === "all" || r.category === filters.category) &&
    (filters.block === "all" || r.block === filters.block) &&
    (filters.priority === "all" || r.priority === filters.priority) &&
    (filters.status === "all" || r.status === filters.status) &&
    (!filters.from || (r.completedAt !== null && toKey(new Date(r.completedAt)) >= filters.from)) &&
    (!filters.to || (r.completedAt !== null && toKey(new Date(r.completedAt)) <= filters.to));

  const shown = pool
    .filter(matches)
    .sort((a, b) => {
      const key = open ? "createdAt" : "completedAt";
      const diff = (a[key] ?? "").localeCompare(b[key] ?? "");
      return open && filters.sort === "oldest" ? diff : -diff;
    });

  const count = (s: string) => pool.filter((r) => r.status === s).length;
  const cards = open
    ? [
        { label: "Total Open Requests", value: pool.length, caption: "submitted or in progress", Icon: ClipboardList },
        { label: "Submitted", value: count("submitted"), caption: "not started", Icon: Hourglass },
        { label: "In Progress", value: count("in_progress"), caption: "being worked on", Icon: Clock },
        { label: "Urgent Requests", value: pool.filter((r) => r.priority === "urgent").length, caption: "need attention", Icon: AlertTriangle },
      ]
    : [
        { label: "Total in History", value: pool.length, caption: "closed requests", Icon: History },
        { label: "Resolved", value: count("resolved"), caption: "completed", Icon: ClipboardList },
        { label: "Rejected", value: count("rejected"), caption: "not accepted", Icon: AlertTriangle },
        { label: "Cancelled", value: count("cancelled"), caption: "cancelled by students", Icon: Hourglass },
      ];

  return (
    <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader
        home="/dashboard/warden"
        title={open ? "Open Requests" : "Maintenance History"}
        subtitle={open ? "Manage maintenance requests from every hostel block." : "Resolved, rejected and cancelled maintenance requests."}
        crumb={open ? "Open Requests" : "History"}
      />

      <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-4">
        {cards.map(({ label, value, caption, Icon }) => (
          <div key={label} className="sa-dashboard-card sa-dashboard-card--stat rounded-[22px] border border-white/60 bg-white/70 p-4 backdrop-blur-[20px]">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-2xl font-bold text-heading">{value}</p>
            <p className="text-[12px] font-medium text-heading/50">{caption}</p>
          </div>
        ))}
      </div>

      <DashboardCard
        title={open ? "Maintenance Requests" : "Closed Requests"}
        subtitle={`Showing ${shown.length} of ${pool.length}`}
        icon={<Wrench className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="flex flex-col gap-4 px-[15px] py-4 sm:px-[19px] sm:py-5"
      >
        <RequestFilters filters={filters} onChange={setFilters} blocks={blocks} statuses={open ? OPEN_STATUSES : FINAL_STATUSES} variant={variant} />
        {pool.length === 0 ? (
          <p className="py-10 text-center text-[13px] font-medium text-heading/50">
            {open ? "No open maintenance requests." : "No closed requests yet."}
          </p>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-[13px] font-medium text-heading/50">No requests match your search or filters.</p>
        ) : (
          <RequestList requests={shown} variant={variant} onView={setViewing} />
        )}
      </DashboardCard>

      {viewing && (
        <WardenRequestModal
          requestId={viewing}
          wardenName={user.fullName}
          readOnly={!open}
          onClose={() => setViewing(null)}
          onDone={(message) => {
            setViewing(null);
            setToast({ id: Date.now(), type: "success", message });
          }}
        />
      )}
      <Toast toast={toast} onDismiss={dismiss} />
    </div>
  );
}
