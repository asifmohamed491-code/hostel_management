"use client";

// StudentMyRoom.tsx — read-only "My Room" page. Data comes only from
// useMyRoom(), which returns SAMPLE data until Phase 2.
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

function Message({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <DashboardCard className="sa-dashboard-card sa-dashboard-card--pearl">
      <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">{icon}</span>
        <p className="text-[15px] font-semibold text-heading">{title}</p>
        <p className="max-w-sm text-[12.5px] font-medium text-heading/50">{text}</p>
      </div>
    </DashboardCard>
  );
}

export function StudentMyRoom({ preview }: { preview?: string }) {
  const { data, loading, error, isSample } = useMyRoom(preview);

  const occupied = data ? data.roommates.length + 1 : 0; // roommates + you
  const available = data ? Math.max(0, data.capacity - occupied) : 0;

  const overview = data
    ? [
        { label: "Hostel Block", value: data.block.name, Icon: Building2 },
        { label: "Room Number", value: data.roomNumber, Icon: DoorOpen },
        { label: "Floor", value: formatFloor(data.floor), Icon: Layers },
        { label: "Room Capacity", value: data.capacity, Icon: BedDouble },
        { label: "Occupied Beds", value: occupied, Icon: UserCheck },
        { label: "Available Beds", value: available, Icon: BedSingle },
      ]
    : [];

  return (
    <div className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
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

      {isSample && (
        <p
          role="note"
          className="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50/90 px-3.5 py-2.5 text-[12.5px] font-semibold text-amber-800"
        >
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          Preview only: this page shows sample data, not your actual room records.
        </p>
      )}

      {loading ? (
        <div aria-busy="true" aria-label="Loading your room" className="h-[320px] animate-pulse rounded-[22px] bg-white/50" />
      ) : error ? (
        <Message icon={<AlertTriangle className="h-5 w-5" />} title="Couldn't load your room" text={error} />
      ) : !data ? (
        <Message
          icon={<DoorOpen className="h-5 w-5" />}
          title="No room assigned"
          text="Your room details will appear here once a room is assigned to you. Contact your warden for help."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 2xl:grid-cols-6">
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
                  ["Block Name", data.block.name],
                  ["Room Number", data.roomNumber],
                  ["Floor", formatFloor(data.floor)],
                  ["Total Capacity", data.capacity],
                  ["Current Occupancy", `${occupied} of ${data.capacity}`],
                  ["Available Beds", available],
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
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11.5px] text-emerald-700">
                  Assigned
                </span>
              </p>
              <p className="flex items-center gap-2 text-[13px] font-semibold text-heading">
                <Building2 className="h-4 w-4 text-primary" aria-hidden />
                {data.block.name}
                {data.block.code ? ` (${data.block.code})` : ""}
              </p>
              {data.block.description && (
                <p className="text-[12.5px] font-medium text-heading/55">{data.block.description}</p>
              )}
            </DashboardCard>
          </div>

          <RoommatesCard roommates={data.roommates} />
        </>
      )}
    </div>
  );
}
