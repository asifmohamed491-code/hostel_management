"use client";

// Table (xl and up) and cards (below) for the Warden Open Requests and History pages.
import { Eye } from "lucide-react";

import { GLASS, PriorityBadge, StatusBadge } from "@/components/dashboard/content/maintenance/MaintenanceParts";
import { cn } from "@/lib/cn";
import { formatDay, type MaintRequest } from "@/lib/maintenance";

const CELL = "sa-student-action-btn border-y border-slate-200/80 bg-white/80 px-3 py-3 text-[12.5px] font-medium text-heading/75 group-hover:bg-white";

function Who({ r }: { r: MaintRequest }) {
  return (
    <>
      <span className="block font-semibold text-heading">{r.createdBy.name}</span>
      <span className="block text-[11.5px] text-heading/50">{r.createdBy.kind === "warden" ? "Warden" : (r.createdBy.registerNumber ?? "No register number")}</span>
    </>
  );
}

export function RequestList({ requests, variant, onView }: { requests: MaintRequest[]; variant: "open" | "history"; onView: (id: string) => void }) {
  const history = variant === "history";
  const heads = history
    ? ["Request ID", "Issue", "Created By", "Block", "Category", "Priority", "Submitted", "Completed", "Status"]
    : ["Request ID", "Student", "Block and Room", "Issue", "Category", "Priority", "Submitted", "Status"];

  return (
    <>
      <div className="oasys-scrollbar hidden overflow-x-auto xl:block">
        <table className="w-full min-w-[980px] border-separate border-spacing-y-2 text-left">
          <thead>
            <tr className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">
              {heads.map((h) => (
                <th key={h} scope="col" className="px-3 pb-1">
                  {h}
                </th>
              ))}
              <th scope="col" className="px-3 pb-1 text-right">
                Action
              </th>
            </tr>
          </thead>
          <tbody data-rows>
            {requests.map((r) => (
              <tr key={r.id} className="group">
                <td className={cn(CELL, "rounded-l-2xl border-l font-semibold text-primary", r.priority === "urgent" && "border-l-4 border-l-red-400")}>{r.id}</td>
                {history ? (
                  <>
                    <td className={`${CELL} max-w-[200px] break-words font-semibold text-heading`}>{r.title}</td>
                    <td className={CELL}><Who r={r} /></td>
                    <td className={CELL}>{r.block}</td>
                    <td className={CELL}>{r.category}</td>
                  </>
                ) : (
                  <>
                    <td className={CELL}><Who r={r} /></td>
                    <td className={CELL}>{r.room ? `${r.block}, ${r.room}` : r.block}</td>
                    <td className={`${CELL} max-w-[200px] break-words`}>
                      <span className="block font-semibold text-heading">{r.title}</span>
                    </td>
                    <td className={CELL}>{r.category}</td>
                  </>
                )}
                <td className={CELL}><PriorityBadge priority={r.priority} /></td>
                <td className={CELL}>{formatDay(r.createdAt)}</td>
                {history && <td className={CELL}>{r.completedAt ? formatDay(r.completedAt) : "-"}</td>}
                <td className={CELL}><StatusBadge status={r.status} /></td>
                <td className={`${CELL} rounded-r-2xl border-r text-right`}>
                  <button type="button" className={GLASS} onClick={() => onView(r.id)} aria-label={`View request ${r.id}`}>
                    <Eye className="h-3.5 w-3.5" />
                    View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul data-rows className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:hidden">
        {requests.map((r) => (
          <li key={r.id} className={cn("sa-student-action-btn flex flex-col gap-2 rounded-2xl border bg-white/80 p-3.5 backdrop-blur-md", r.priority === "urgent" ? "border-red-300" : "border-slate-200/80")}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-primary">{r.id}</span>
              <StatusBadge status={r.status} />
            </div>
            <p className="break-words text-[14px] font-semibold text-heading">{r.title}</p>
            <p className="text-[12px] font-medium text-heading/60">
              {r.category}, {r.room ? `${r.block}, ${r.room}` : r.block}
            </p>
            <p className="text-[12px] font-medium text-heading/60">
              {r.createdBy.name}
              {r.createdBy.kind === "warden" ? " (Warden)" : r.createdBy.registerNumber ? `, ${r.createdBy.registerNumber}` : ""}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <PriorityBadge priority={r.priority} />
                <span className="text-[11.5px] font-medium text-heading/45">
                  {history && r.completedAt ? `Completed ${formatDay(r.completedAt)}` : formatDay(r.createdAt)}
                </span>
              </span>
              <button type="button" className={GLASS} onClick={() => onView(r.id)} aria-label={`View request ${r.id}`}>
                <Eye className="h-3.5 w-3.5" />
                View
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
