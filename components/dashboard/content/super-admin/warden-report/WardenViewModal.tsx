"use client";

// WardenViewModal.tsx — read-only warden details (Full Name, Email Address,
// Phone Number, Assigned Hostel Block, Assignment Status). Opens from the View
// button of the Warden Report. Uses the shared accessible modal shell
// (RoomModal: focus trap, Esc / backdrop / X close, bottom sheet on mobile).
//
// The data is loaded live from MongoDB through GET /api/wardens/:id when the
// modal opens (not copied from the table row), so it is always the saved
// record. Passwords / auth data are never part of the response.
import { useEffect } from "react";
import { AlertTriangle, UserRound } from "lucide-react";

import { RoomModal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import { WardenStatusBadge } from "@/components/dashboard/content/super-admin/warden-report/WardenReportList";
import { isWardenAssigned, useWardenDetails } from "@/components/dashboard/content/super-admin/warden-report/useWardenDetails";

const NOT_SET = <span className="text-heading/40">Not available</span>;

const GLASS_BUTTON =
  "sa-student-action-btn inline-flex w-full items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 px-4 py-2.5 text-[13px] font-semibold text-heading/70 backdrop-blur-md transition-all duration-200 hover:border-primary/40 hover:bg-white hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-heading/45">{label}</dt>
      <dd className="mt-0.5 break-words text-[13px] font-medium text-heading">{children}</dd>
    </div>
  );
}

interface WardenViewModalProps {
  wardenId: string;
  /** Name from the table row, shown in the title until the live record arrives. */
  wardenName: string;
  onClose: () => void;
  /** The warden was deleted since the report loaded. */
  onNotFound: () => void;
}

export function WardenViewModal({ wardenId, wardenName, onClose, onNotFound }: WardenViewModalProps) {
  const { state, reload } = useWardenDetails(wardenId);

  const notFound = state.status === "error" && state.notFound;
  useEffect(() => {
    if (notFound) onNotFound();
  }, [notFound, onNotFound]);

  const warden = state.status === "ready" ? state.data.warden : null;
  const blocks = state.status === "ready" ? state.data.availableBlocks : [];
  const assigned = warden ? isWardenAssigned(warden, blocks) : false;

  return (
    <RoomModal
      title={warden?.fullName ?? wardenName}
      description="Warden details"
      icon={<UserRound className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        {state.status === "loading" && (
          <div aria-busy="true" aria-label="Loading warden" className="sa-student-action-btn flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white/70 p-3.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex flex-col gap-1.5">
                <div className="h-2.5 w-20 animate-pulse rounded bg-slate-200/60" />
                <div className="h-3.5 w-44 max-w-full animate-pulse rounded bg-slate-200/70" />
              </div>
            ))}
          </div>
        )}

        {state.status === "error" && !state.notFound && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-primary/25 bg-white/50 px-4 py-8 text-center">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <p className="text-[14px] font-semibold text-heading">Couldn&apos;t load this warden</p>
              <p className="mt-1 text-[12.5px] font-medium text-heading/50">{state.message}</p>
            </div>
            <button type="button" onClick={reload} className="sa-student-action-btn inline-flex items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-[12.5px] font-semibold text-heading/70 backdrop-blur-md hover:border-primary/40 hover:bg-white hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
              Try again
            </button>
          </div>
        )}

        {warden && (
          <section className="sa-student-action-btn rounded-2xl border border-slate-200/80 bg-white/70 p-3.5 backdrop-blur-md">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <Item label="Full Name">{warden.fullName}</Item>
              <Item label="Email Address">{warden.email}</Item>
              <Item label="Phone Number">{warden.phone || NOT_SET}</Item>
              <Item label="Assigned Hostel Block">
                {assigned ? (
                  warden.hostelBlock
                ) : warden.hostelBlock ? (
                  <>
                    {warden.hostelBlock} <span className="text-heading/40">(not an existing block)</span>
                  </>
                ) : (
                  <span className="text-heading/40">Not assigned</span>
                )}
              </Item>
              <Item label="Assignment Status">
                <WardenStatusBadge status={assigned ? "assigned" : "unassigned"} />
              </Item>
            </dl>
          </section>
        )}

        <button type="button" onClick={onClose} className={GLASS_BUTTON}>
          Close
        </button>
      </div>
    </RoomModal>
  );
}
