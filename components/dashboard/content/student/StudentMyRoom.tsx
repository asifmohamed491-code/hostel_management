"use client";

// StudentMyRoom.tsx — read-only "My Room" page. All data comes from
// useMyRoom() (GET /api/student/room).
import Link from "next/link";
import {
  AlertTriangle,
  BedDouble,
  BedSingle,
  Building2,
  ChevronRight,
  ClipboardCheck,
  DoorOpen,
  Info,
  Layers,
  UserCheck,
} from "lucide-react";

import { DashboardReveal } from "@/components/dashboard/motion/DashboardMotion";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { RoommatesCard } from "@/components/dashboard/content/student/my-room/RoommatesCard";
import { useMyRoom } from "@/hooks/useMyRoom";
import { formatFloor } from "@/lib/hostel-rooms";

const CARD_BODY = "px-[15px] py-4 sm:px-[19px] sm:py-5";

function DetailList({ items }: { items: [string, string | number][] }) {
  return (
    <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2.5">
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</dt>
          <dd className="mt-0.5 break-words text-[13.5px] font-semibold text-heading">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50/90 px-3.5 py-2.5 text-[12.5px] font-semibold text-amber-800"
    >
      <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

function Message({
  icon,
  title,
  text,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <DashboardCard className="sa-dashboard-card sa-dashboard-card--pearl">
      <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">{icon}</span>
        <p className="text-[15px] font-semibold text-heading">{title}</p>
        <p className="max-w-sm text-[12.5px] font-medium text-heading/50">{text}</p>
        {children}
      </div>
    </DashboardCard>
  );
}

export function StudentMyRoom() {
  const { data, loading, error, retry } = useMyRoom();

  const assignment = data && data.status !== "unassigned" ? data : null;
  const room = assignment?.room ?? null;
  const blockName = assignment?.block.name ?? "Not recorded";
  const known = (value: number | undefined) => value ?? "Not available";
  const floor = room ? formatFloor(room.floor) : "Not available";

  const overview = assignment
    ? [
        { label: "Hostel Block", value: blockName, Icon: Building2 },
        { label: "Room Number", value: assignment.roomNumber, Icon: DoorOpen },
        { label: "Floor", value: floor, Icon: Layers },
        { label: "Room Capacity", value: known(room?.capacity), Icon: BedDouble },
        { label: "Occupied Beds", value: known(room?.occupied), Icon: UserCheck },
        { label: "Available Beds", value: known(room?.available), Icon: BedSingle },
      ]
    : [];

  return (
    <DashboardReveal ready={!loading} className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      <div>
        <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">My Room</h1>
        <p className="mt-1 text-[13px] font-medium text-heading/55">
          View your hostel room and accommodation details.
        </p>
        <nav aria-label="Breadcrumb" className="mt-1.5">
          <ol className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <li>
              <Link href="/dashboard/student" className="transition-colors hover:text-primary">
                Dashboard
              </Link>
            </li>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <li aria-current="page" className="text-heading/70">
              My Room
            </li>
          </ol>
        </nav>
      </div>

      {loading ? (
        <div aria-busy="true" aria-label="Loading your room" className="h-[320px] animate-pulse rounded-[22px] bg-white/50" />
      ) : error ? (
        <Message icon={<AlertTriangle className="h-5 w-5" />} title="Couldn't load your room" text={error}>
          <button
            type="button"
            onClick={retry}
            className="mt-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-white shadow-md shadow-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            Try again
          </button>
        </Message>
      ) : !assignment ? (
        <Message
          icon={<DoorOpen className="h-5 w-5" />}
          title="No Room Assigned"
          text="Your room details will appear here once a room is assigned to you. Contact your warden for help."
        />
      ) : (
        <>
          {assignment.status === "unverified" && (
            <Notice>
              Your room number has no matching room record in this block, so capacity and bed details are not
              available. Ask your warden to check your assignment.
            </Notice>
          )}
          {assignment.unlistedOccupants > 0 && (
            <Notice>
              Some occupants of this room are recorded under a different block and are not listed. Ask your warden
              to check the records.
            </Notice>
          )}

          <div data-reveal-group className="grid grid-cols-2 gap-3.5 md:grid-cols-3 2xl:grid-cols-6">
            {overview.map(({ label, value, Icon }) => (
              <div
                key={label}
                className="sa-dashboard-card sa-dashboard-card--stat group relative overflow-hidden rounded-[22px] border border-white/60 bg-white/70 p-4 backdrop-blur-[20px] transition-all duration-300 hover:-translate-y-1 hover:shadow-xl"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Icon className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-3 break-words text-[19px] font-bold leading-tight text-heading xl:text-[22px]">{value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3 xl:gap-5">
            <DashboardCard
              title="Room Details"
              icon={<BedDouble className="h-[18px] w-[18px]" />}
              className="sa-dashboard-card sa-dashboard-card--pearl xl:col-span-2"
              bodyClassName={CARD_BODY}
            >
              <DetailList
                items={[
                  ["Block Name", blockName],
                  ["Room Number", assignment.roomNumber],
                  ["Floor", floor],
                  ["Total Capacity", known(room?.capacity)],
                  ["Current Occupancy", room ? `${room.occupied} of ${room.capacity}` : "Not available"],
                  ["Available Beds", known(room?.available)],
                ]}
              />
            </DashboardCard>

            <DashboardCard
              title="Room Assignment"
              icon={<ClipboardCheck className="h-[18px] w-[18px]" />}
              className="sa-dashboard-card sa-dashboard-card--lilac"
              bodyClassName={`${CARD_BODY} flex flex-col gap-3`}
            >
              <p className="flex items-center justify-between gap-3 text-[12.5px] font-semibold text-heading/60">
                Assignment status
                <span
                  className={`rounded-full border px-2.5 py-1 text-[11.5px] ${
                    assignment.status === "assigned"
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-amber-300 bg-amber-50 text-amber-800"
                  }`}
                >
                  {assignment.status === "assigned" ? "Assigned" : "Needs verification"}
                </span>
              </p>
              <p className="flex items-center gap-2 text-[13px] font-semibold text-heading">
                <Building2 className="h-4 w-4 text-primary" aria-hidden />
                {blockName}
                {assignment.block.code ? ` (${assignment.block.code})` : ""}
              </p>
              {assignment.block.description && (
                <p className="text-[12.5px] font-medium text-heading/55">{assignment.block.description}</p>
              )}
            </DashboardCard>
          </div>

          <RoommatesCard roommates={assignment.roommates} />
        </>
      )}
    </DashboardReveal>
  );
}
