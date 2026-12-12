"use client";

// Pieces shared by the Student and Warden Maintenance pages.
import Link from "next/link";
import { AlertTriangle, Check, ChevronRight, Info, X } from "lucide-react";

import { cn } from "@/lib/cn";
import {
  STATUS_LABEL,
  formatDateTime,
  locationLabel,
  type MaintPriority,
  type MaintRequest,
  type MaintStatus,
} from "@/lib/maintenance";

export { FIELD, GLASS, PRIMARY } from "@/components/dashboard/content/rules/RulesParts";

const STATUS_TONE: Record<MaintStatus, string> = {
  submitted: "border-sky-200 bg-sky-50 text-sky-700",
  in_progress: "border-amber-300 bg-amber-50 text-amber-800",
  resolved: "border-emerald-200 bg-emerald-50 text-emerald-700",
  rejected: "border-red-200 bg-red-50 text-red-700",
  cancelled: "border-slate-200 bg-slate-100 text-slate-600",
};

export function StatusBadge({ status }: { status: MaintStatus }) {
  return <span className={cn("whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", STATUS_TONE[status])}>{STATUS_LABEL[status]}</span>;
}

export function PriorityBadge({ priority }: { priority: MaintPriority }) {
  return priority === "urgent" ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-50 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
      <AlertTriangle className="h-3 w-3" aria-hidden />
      Urgent
    </span>
  ) : (
    <span className="rounded-full border border-slate-200 bg-white/70 px-2.5 py-0.5 text-[11px] font-semibold text-heading/55">Normal</span>
  );
}

export function PageHeader({
  home,
  title,
  subtitle,
  crumb,
  children,
}: {
  home: string;
  title: string;
  subtitle: string;
  crumb: string;
  children?: React.ReactNode;
}) {
  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">{title}</h1>
          <p className="mt-1 text-[13px] font-medium text-heading/55">{subtitle}</p>
          <nav aria-label="Breadcrumb" className="mt-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <Link href={home} className="hover:text-primary">
              Dashboard
            </Link>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            <span>Maintenance</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            <span aria-current="page" className="text-heading/70">
              {crumb}
            </span>
          </nav>
        </div>
        {children}
      </div>
      <p role="note" className="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50/90 px-3.5 py-2.5 text-[12.5px] font-semibold text-amber-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        Preview only: sample maintenance requests. Changes stay in this browser and are not saved to the hostel records.
      </p>
    </>
  );
}

/** Submitted, In Progress, then the final step (Resolved, Rejected or Cancelled). */
export function Progress({ status }: { status: MaintStatus }) {
  const final: MaintStatus = status === "rejected" || status === "cancelled" ? status : "resolved";
  const steps: MaintStatus[] = ["submitted", "in_progress", final];
  const current = status === "submitted" ? 0 : status === "in_progress" ? 1 : 2;
  const bad = status === "rejected" || status === "cancelled";
  return (
    <ol aria-label="Progress" className="flex items-center">
      {steps.map((s, i) => {
        const done = i <= current;
        return (
          <li key={s} className="flex flex-1 items-center last:flex-none">
            <span className="flex flex-col items-center gap-1">
              <span
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full border text-white",
                  done ? (i === 2 && bad ? "border-red-500 bg-red-500" : "border-primary bg-primary") : "border-slate-300 bg-white"
                )}
              >
                {done && (i === 2 && bad ? <X className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />)}
              </span>
              <span className={cn("text-[11px] font-semibold", done ? "text-heading" : "text-heading/40")}>{STATUS_LABEL[s]}</span>
            </span>
            {i < steps.length - 1 && <span className={cn("mx-2 mb-4 h-0.5 flex-1", i < current ? "bg-primary" : "bg-slate-200")} />}
          </li>
        );
      })}
    </ol>
  );
}

export function Timeline({ request }: { request: MaintRequest }) {
  return (
    <ol className="flex flex-col gap-2.5 border-l-2 border-primary/20 pl-4">
      {request.history.map((entry, i) => {
        const remark = i > 0 && request.history[i - 1]!.status === entry.status && entry.status === request.history[i - 1]!.status && entry.status !== "submitted";
        return (
          <li key={`${entry.at}-${i}`} className="relative">
            <span className="absolute -left-[22px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
            <p className="text-[12.5px] font-semibold text-heading">{remark ? "Remarks updated" : STATUS_LABEL[entry.status]}</p>
            <p className="text-[11.5px] font-medium text-heading/50">
              {entry.by}, {formatDateTime(entry.at)}
            </p>
            {entry.note && <p className="mt-0.5 break-words text-[12px] font-medium text-heading/70">{entry.note}</p>}
          </li>
        );
      })}
    </ol>
  );
}

/** Read-only details, used by the Student and Warden dialogs. */
export function RequestDetails({ request: r, showStudent }: { request: MaintRequest; showStudent: boolean }) {
  const rows: [string, string][] = [
    ["Request ID", r.id],
    ["Category", r.category],
    ...(showStudent
      ? ([
          [r.createdBy.kind === "student" ? "Student" : "Created by (Warden)", r.createdBy.name],
          ["Register Number", r.createdBy.registerNumber ?? "Not applicable"],
        ] as [string, string][])
      : []),
    ["Hostel Block and Room", locationLabel(r)],
    ["Submitted", formatDateTime(r.createdAt)],
    ["Last Updated", formatDateTime(r.updatedAt)],
    ...(r.completedAt ? ([["Completed", formatDateTime(r.completedAt)]] as [string, string][]) : []),
  ];
  const note = (label: string, text: string | null) =>
    text ? (
      <div className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
        <p className="mt-0.5 whitespace-pre-line break-words text-[12.5px] font-medium text-heading/75">{text}</p>
      </div>
    ) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={r.status} />
        <PriorityBadge priority={r.priority} />
        {r.isSample && <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">Sample</span>}
      </div>
      <Progress status={r.status} />
      <div>
        <p className="break-words text-[14px] font-semibold text-heading">{r.title}</p>
        <p className="mt-1 whitespace-pre-line break-words text-[12.5px] font-medium text-heading/70">{r.description}</p>
      </div>
      <dl className="grid grid-cols-2 gap-2">
        {rows.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2">
            <dt className="text-[11px] font-medium text-heading/45">{label}</dt>
            <dd className="mt-0.5 break-words text-[12.5px] font-semibold text-heading">{value}</dd>
          </div>
        ))}
      </dl>
      {note("Warden remarks", r.remarks)}
      {note("Rejection reason", r.rejectionReason)}
      {note("Resolution note", r.resolutionNote)}
      <div>
        <h3 className="mb-2 text-[13px] font-semibold text-heading">Status history</h3>
        <Timeline request={r} />
      </div>
    </div>
  );
}
