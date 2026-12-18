"use client";

// WardenVacantRooms.tsx — "Vacant Rooms": every room with a free bed, grouped
// by block, with a bed-by-bed picture of each room. Data: GET /api/warden/rooms/vacant.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BedDouble, BedSingle, Building2, ChevronRight, DoorOpen, Eye, Search, Sparkles, UserPlus } from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { RoomViewModal } from "@/components/dashboard/content/super-admin/rooms/RoomViewModal";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { cn } from "@/lib/cn";
import { formatFloor, getOccupancyPercent, type RoomRow } from "@/lib/hostel-rooms";

interface BlockTotals {
  name: string;
  rooms: number;
  vacantRooms: number;
  emptyRooms: number;
  capacity: number;
  freeBeds: number;
}

interface VacantResponse {
  rooms: RoomRow[];
  blocks: BlockTotals[];
  summary: { totalRooms: number; vacantRooms: number; emptyRooms: number; freeBeds: number };
}

const HOME = "/dashboard/warden";

export function WardenVacantRooms() {
  const [data, setData] = useState<VacantResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [block, setBlock] = useState("all");
  const [kind, setKind] = useState<"all" | "empty" | "partial">("all");
  const [query, setQuery] = useState("");
  const [viewing, setViewing] = useState<RoomRow | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      setError(null);
      try {
        const res = await fetch("/api/warden/rooms/vacant", { credentials: "include", cache: "no-store", signal: controller.signal });
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message ?? "Unable to load vacant rooms.");
        setData(body as VacantResponse);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Unable to load vacant rooms.");
      }
    })();
    return () => controller.abort();
  }, [reloadKey]);

  const rooms = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (data?.rooms ?? []).filter(
      (r) =>
        (block === "all" || r.hostelBlock === block) &&
        (kind === "all" || (kind === "empty" ? r.occupied === 0 : r.occupied > 0)) &&
        (!needle || r.roomNumber.toLowerCase().includes(needle))
    );
  }, [data, block, kind, query]);

  const closeView = useCallback(() => setViewing(null), []);
  const s = data?.summary;
  const occupancy = data ? 100 - Math.round((s!.freeBeds / Math.max(1, data.blocks.reduce((t, b) => t + b.capacity, 0))) * 100) : 0;

  const stats = [
    { label: "Vacant Rooms", value: s?.vacantRooms, caption: `of ${s?.totalRooms ?? "—"} rooms have space`, Icon: DoorOpen },
    { label: "Free Beds", value: s?.freeBeds, caption: "ready to allot right now", Icon: BedSingle },
    { label: "Empty Rooms", value: s?.emptyRooms, caption: "nobody assigned yet", Icon: Sparkles },
    { label: "Occupancy", value: data ? `${occupancy}%` : undefined, caption: "of all beds are taken", Icon: BedDouble },
  ];

  return (
    <DashboardReveal ready={data !== null || error !== null} className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">Vacant Rooms</h1>
          <p className="mt-1 text-[13px] font-medium text-heading/55">Rooms with free beds, ready for new students.</p>
          <nav aria-label="Breadcrumb" className="mt-1.5">
            <ol className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
              <li><Link href={HOME} className="transition-colors hover:text-primary">Dashboard</Link></li>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <li><Link href={`${HOME}/rooms`} className="transition-colors hover:text-primary">Rooms</Link></li>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <li aria-current="page" className="text-heading/70">Vacant Rooms</li>
            </ol>
          </nav>
        </div>
        <Link href={`${HOME}/rooms/allotment`} className="btn btn-primary">
          <UserPlus className="h-4 w-4" />
          Allot a Student
        </Link>
      </div>

      <div data-reveal-group className="grid grid-cols-2 gap-3.5 xl:grid-cols-4 xl:gap-4">
        {stats.map(({ label, value, caption, Icon }) => (
          <div key={label} className="sa-dashboard-card sa-dashboard-card--stat relative overflow-hidden rounded-[22px] border border-white/60 bg-white/70 p-4 backdrop-blur-[20px] xl:p-5">
            <span aria-hidden className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-primary/10 blur-xl" />
            <div className="relative flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
            </div>
            <p data-count className="relative mt-3 text-2xl font-bold tracking-tight text-heading xl:text-[28px]">{value ?? "—"}</p>
            <p className="relative mt-1.5 truncate text-[12px] font-medium text-heading/50">{caption}</p>
          </div>
        ))}
      </div>

      {data && data.blocks.length > 0 && (
        <div data-reveal-group className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {data.blocks.map((b) => {
            const taken = b.capacity === 0 ? 0 : Math.round(((b.capacity - b.freeBeds) / b.capacity) * 100);
            const active = block === b.name;
            return (
              <button
                key={b.name}
                type="button"
                onClick={() => setBlock(active ? "all" : b.name)}
                aria-pressed={active}
                className={cn(
                  "sa-dashboard-card rounded-[20px] border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                  active ? "border-primary/40 bg-primary/[0.08] shadow-[0_12px_30px_-16px_rgba(110,66,245,0.6)]" : "border-white/60 bg-white/70"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[14px] font-bold text-heading">
                    <Building2 className="h-4 w-4 text-primary" />
                    {b.name}
                  </span>
                  <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold", b.freeBeds ? "bg-emerald-500/10 text-emerald-600" : "bg-rose-500/10 text-rose-500")}>
                    {b.freeBeds ? `${b.freeBeds} free beds` : "Full"}
                  </span>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-heading/[0.07]">
                  <span data-bar className="block h-full origin-left rounded-full bg-gradient-to-r from-primary-light to-primary" style={{ width: `${taken}%` }} />
                </div>
                <p className="mt-2 text-[12px] font-medium text-heading/50">
                  {b.vacantRooms} of {b.rooms} rooms have space · {taken}% full
                </p>
              </button>
            );
          })}
        </div>
      )}

      <DashboardCard
        title="Rooms With Space"
        subtitle={data ? `${rooms.length} ${rooms.length === 1 ? "room" : "rooms"} shown` : error ? "Unable to load" : "Loading rooms"}
        icon={<BedDouble className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="px-[15px] pb-5 pt-4 sm:px-[19px]"
      >
        <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <label className="relative block flex-1">
            <span className="sr-only">Search by room number</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by room number"
              maxLength={30}
              className="w-full rounded-xl border border-slate-200/80 bg-white/80 py-2.5 pl-9 pr-3 text-[13px] font-medium text-heading placeholder:text-heading/40 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </label>
          <div role="radiogroup" aria-label="Room type" className="flex gap-1 rounded-xl border border-slate-200/80 bg-white/70 p-1">
            {(
              [
                ["all", "All"],
                ["empty", "Empty"],
                ["partial", "Partly filled"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={kind === value}
                onClick={() => setKind(value)}
                className={cn(
                  "flex-1 rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-colors sm:flex-none",
                  kind === value ? "bg-primary text-white shadow-sm" : "text-heading/60 hover:text-primary"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <AlertTriangle className="h-6 w-6 text-primary" />
            <p role="alert" className="text-[14px] font-semibold text-heading">{error}</p>
            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn btn-glass btn-sm">Try again</button>
          </div>
        ) : !data ? (
          <div aria-busy="true" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-40 animate-pulse rounded-2xl bg-slate-200/50" />)}
          </div>
        ) : rooms.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center">
            <DoorOpen className="h-7 w-7 text-primary" />
            <p className="text-[15px] font-semibold text-heading">{data.rooms.length ? "No rooms match these filters" : "Every room is full"}</p>
            <p className="text-[12.5px] font-medium text-heading/50">
              {data.rooms.length ? "Try another block or room type." : "There are no free beds anywhere in the hostel right now."}
            </p>
          </div>
        ) : (
          <DashboardSwap id={`${block}|${kind}|${query}`}>
            <ul data-rows className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {rooms.map((room) => {
                const free = room.capacity - room.occupied;
                return (
                  <li key={room.id} className="group flex flex-col gap-3 rounded-2xl border border-white/70 bg-white/75 p-4 shadow-[0_8px_24px_-18px_rgba(76,29,149,0.5)] transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/25 hover:shadow-[0_16px_34px_-18px_rgba(110,66,245,0.55)]">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[20px] font-bold leading-none text-heading">{room.roomNumber}</p>
                        <p className="mt-1.5 text-[12px] font-medium text-heading/50">
                          {room.hostelBlock} · Floor {formatFloor(room.floor)}
                        </p>
                      </div>
                      <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", room.occupied === 0 ? "bg-emerald-500/10 text-emerald-600" : "bg-amber-500/10 text-amber-600")}>
                        {room.occupied === 0 ? "Empty" : "Partly filled"}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5" aria-label={`${room.occupied} of ${room.capacity} beds taken`}>
                      {Array.from({ length: room.capacity }, (_, i) => {
                        const taken = i < room.occupied;
                        return (
                          <span
                            key={i}
                            className={cn(
                              "flex h-8 w-8 items-center justify-center rounded-lg border",
                              taken ? "border-primary/20 bg-primary/10 text-primary" : "border-dashed border-emerald-300 bg-emerald-50 text-emerald-500"
                            )}
                          >
                            <BedSingle className="h-4 w-4" />
                          </span>
                        );
                      })}
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[12px] font-semibold">
                        <span className="text-emerald-600">{free} {free === 1 ? "bed" : "beds"} free</span>
                        <span className="text-heading/45">{getOccupancyPercent(room)}% full</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-heading/[0.07]">
                        <span className="block h-full rounded-full bg-gradient-to-r from-primary-light to-primary" style={{ width: `${getOccupancyPercent(room)}%` }} />
                      </div>
                    </div>

                    <div className="mt-auto flex gap-2">
                      <button type="button" onClick={() => setViewing(room)} className="btn btn-glass btn-sm flex-1" aria-label={`View room ${room.roomNumber}`}>
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </button>
                      <Link href={`${HOME}/rooms/allotment?room=${encodeURIComponent(room.roomNumber)}`} className="btn btn-primary btn-sm flex-1">
                        <UserPlus className="h-3.5 w-3.5" />
                        Allot
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          </DashboardSwap>
        )}
      </DashboardCard>

      {viewing && <RoomViewModal room={viewing} onClose={closeView} apiBase="/api/warden" />}
    </DashboardReveal>
  );
}
