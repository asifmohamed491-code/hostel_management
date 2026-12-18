"use client";

// WardenReportList.tsx — the warden table: a real table on xl screens and
// stacked cards below that (no horizontal page overflow). Row/cell styling is
// the same as the Student Report table (StudentList.tsx).
//
// View opens the read-only warden modal, Edit opens the edit modal (both are
// handled by the page: SuperAdminWardenReport).
import { Eye, Pencil } from "lucide-react";

import { StudentAvatar } from "@/components/dashboard/content/super-admin/students/StudentBadges";
import { cn } from "@/lib/cn";
import type { WardenAssignmentStatus, WardenReportRow } from "@/lib/super-admin-warden-report";

const DASH = <span className="text-heading/35">—</span>;

const ACTION_BUTTON =
  "sa-student-action-btn inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-2 " +
  "text-[12.5px] font-semibold text-heading/70 backdrop-blur-md transition-all duration-200 hover:border-primary/40 hover:bg-white hover:text-heading " +
  "disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-200/80 disabled:hover:bg-white/80 " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

const CELL =
  "sa-student-action-btn border-y border-slate-200/80 bg-white/80 px-3 py-3 text-[12.5px] font-medium text-heading/75 transition-colors group-hover:bg-white";

export function WardenStatusBadge({ status }: { status: WardenAssignmentStatus }) {
  const assigned = status === "assigned";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-semibold ring-1 ring-inset",
        assigned
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200/70"
          : "bg-amber-50 text-amber-700 ring-amber-200/70"
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", assigned ? "bg-emerald-500" : "bg-amber-500")} />
      {assigned ? "Assigned" : "Unassigned"}
    </span>
  );
}

interface RowActionsProps {
  warden: WardenReportRow;
  onView: (warden: WardenReportRow) => void;
  onEdit: (warden: WardenReportRow) => void;
}

function RowActions({ warden, onView, onEdit }: RowActionsProps) {
  return (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={() => onView(warden)} aria-label={`View ${warden.fullName}`} className={ACTION_BUTTON}>
        <Eye className="h-3.5 w-3.5" />
        View
      </button>
      <button type="button" onClick={() => onEdit(warden)} aria-label={`Edit ${warden.fullName}`} className={ACTION_BUTTON}>
        <Pencil className="h-3.5 w-3.5" />
        Edit
      </button>
    </div>
  );
}

interface WardenReportListProps {
  wardens: WardenReportRow[];
  /** Serial number of the first row on this page (page offset + 1). */
  startIndex: number;
  onView: (warden: WardenReportRow) => void;
  onEdit: (warden: WardenReportRow) => void;
}

export function WardenReportList({ wardens, startIndex, onView, onEdit }: WardenReportListProps) {
  return (
    <>
      {/* Table (xl and up) */}
      <div className="oasys-scrollbar hidden overflow-x-auto xl:block">
        <table className="w-full min-w-[900px] border-separate border-spacing-y-2 text-left">
          <thead>
            <tr className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">
              {["S.No", "Warden Name", "Email", "Phone Number", "Assigned Hostel Block", "Status"].map((h) => (
                <th key={h} scope="col" className="px-3 pb-1 font-semibold leading-tight">
                  {h}
                </th>
              ))}
              <th scope="col" className="px-3 pb-1 text-right font-semibold">
                Actions
              </th>
            </tr>
          </thead>
          <tbody data-rows>
            {wardens.map((w, i) => (
              <tr key={w.id} className="group">
                <td className={`${CELL} w-14 rounded-l-2xl border-l tabular-nums text-heading/60`}>{startIndex + i}</td>
                <td className={CELL}>
                  <div className="flex min-w-0 items-center gap-3">
                    <StudentAvatar name={w.fullName} />
                    <p className="truncate text-[13px] font-semibold text-heading">{w.fullName}</p>
                  </div>
                </td>
                <td className={CELL}>
                  <span className="block max-w-[11.5rem] truncate" title={w.email}>{w.email}</span>
                </td>
                <td className={`${CELL} whitespace-nowrap`}>{w.phone ?? DASH}</td>
                <td className={CELL}>{w.hostelBlock ?? DASH}</td>
                <td className={CELL}>
                  <WardenStatusBadge status={w.status} />
                </td>
                <td className={`${CELL} rounded-r-2xl border-r`}>
                  <RowActions warden={w} onView={onView} onEdit={onEdit} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Cards (below xl) */}
      <ul data-rows className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:hidden">
        {wardens.map((w, i) => (
          <li
            key={w.id}
            className="sa-student-action-btn flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-3.5 backdrop-blur-md"
          >
            <div className="flex items-center gap-3">
              <StudentAvatar name={w.fullName} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-heading">{w.fullName}</p>
                <p className="truncate text-[12px] font-medium text-heading/50">{w.email}</p>
              </div>
              <WardenStatusBadge status={w.status} />
            </div>

            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-heading/[0.06] pt-3 text-[12px]">
              <div className="min-w-0">
                <dt className="font-medium text-heading/45">S.No</dt>
                <dd className="mt-0.5 font-semibold tabular-nums text-heading/80">{startIndex + i}</dd>
              </div>
              <div className="min-w-0">
                <dt className="font-medium text-heading/45">Phone Number</dt>
                <dd className="mt-0.5 truncate font-semibold text-heading/80">{w.phone ?? DASH}</dd>
              </div>
              <div className="col-span-2 min-w-0">
                <dt className="font-medium text-heading/45">Assigned Hostel Block</dt>
                <dd className="mt-0.5 truncate font-semibold text-heading/80">{w.hostelBlock ?? DASH}</dd>
              </div>
            </dl>

            <RowActions warden={w} onView={onView} onEdit={onEdit} />
          </li>
        ))}
      </ul>
    </>
  );
}
