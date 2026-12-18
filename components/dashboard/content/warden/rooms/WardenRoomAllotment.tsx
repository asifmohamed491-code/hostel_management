"use client";

// WardenRoomAllotment.tsx — "Allotment": pick a student, pick a room with a free
// bed, and allot / move / vacate. Students come from GET /api/warden/allotment,
// rooms from GET /api/warden/rooms/vacant, changes go to POST /api/warden/allotment
// (which re-checks capacity on the server and notifies the student).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowRight,
  BedDouble,
  BedSingle,
  Building2,
  CheckCircle2,
  ChevronRight,
  DoorOpen,
  Hourglass,
  Loader2,
  LogOut,
  Search,
  UserCheck,
  Users,
} from "lucide-react";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { cn } from "@/lib/cn";
import { formatFloor, type RoomRow } from "@/lib/hostel-rooms";

const HOME = "/dashboard/warden";

interface AllotStudent {
  id: string;
  fullName: string;
  registerNumber: string | null;
  department: string | null;
  year: string | null;
  hostelBlock: string | null;
  roomNumber: string | null;
}

type Tab = "unallocated" | "allocated" | "all";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");

export function WardenRoomAllotment() {
  const params = useSearchParams();
  const wantedRoom = params.get("room");

  const [tab, setTab] = useState<Tab>("unallocated");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [students, setStudents] = useState<AllotStudent[] | null>(null);
  const [counts, setCounts] = useState({ total: 0, allocated: 0, unallocated: 0 });
  const [rooms, setRooms] = useState<RoomRow[] | null>(null);
  const [freeBeds, setFreeBeds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState<AllotStudent | null>(null);
  const [roomNumber, setRoomNumber] = useState<string | null>(wantedRoom);
  const [block, setBlock] = useState("all");
  const [busy, setBusy] = useState(false);
  const [confirmVacate, setConfirmVacate] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const roomsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);

  // Students for the current tab and search
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const qs = new URLSearchParams({ allocation: tab, query: search });
        const res = await fetch(`/api/warden/allotment?${qs}`, { credentials: "include", cache: "no-store", signal: controller.signal });
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message ?? "Unable to load students.");
        setStudents(body.students);
        setCounts(body.counts);
        setError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Unable to load students.");
      }
    })();
    return () => controller.abort();
  }, [tab, search, reloadKey]);

  // Rooms that still have a free bed
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/warden/rooms/vacant", { credentials: "include", cache: "no-store", signal: controller.signal });
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message ?? "Unable to load rooms.");
        setRooms(body.rooms);
        setFreeBeds(body.summary.freeBeds);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Unable to load rooms.");
      }
    })();
    return () => controller.abort();
  }, [reloadKey]);

  const blocks = useMemo(() => [...new Set((rooms ?? []).map((r) => r.hostelBlock))], [rooms]);
  const shownRooms = useMemo(
    () => (rooms ?? []).filter((r) => (block === "all" || r.hostelBlock === block) && r.roomNumber !== selected?.roomNumber),
    [rooms, block, selected]
  );
  const chosenRoom = rooms?.find((r) => r.roomNumber === roomNumber) ?? null;

  const notify = (type: "success" | "error", message: string) => setToast({ id: Date.now(), type, message });
  const dismiss = useCallback(() => setToast(null), []);

  function pick(student: AllotStudent) {
    setSelected(student);
    if (roomNumber && roomNumber === student.roomNumber) setRoomNumber(null);
    // On phones the room picker is below the list: bring it into view.
    if (window.matchMedia("(max-width: 1023px)").matches) {
      requestAnimationFrame(() => roomsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  async function send(nextRoom: string | null) {
    if (!selected || busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/warden/allotment", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId: selected.id, roomNumber: nextRoom }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        notify("error", body?.message ?? "Something went wrong. Please try again.");
        setReloadKey((k) => k + 1); // the room may have filled up meanwhile
        return;
      }
      notify("success", body.message);
      setSelected(null);
      setRoomNumber(null);
      setReloadKey((k) => k + 1);
    } catch {
      notify("error", "Network error. Please try again.");
    } finally {
      setBusy(false);
      setConfirmVacate(false);
    }
  }

  const stats = [
    { label: "Total Students", value: counts.total, caption: "registered in the hostel", Icon: Users },
    { label: "Allotted", value: counts.allocated, caption: "have a room", Icon: UserCheck },
    { label: "Waiting", value: counts.unallocated, caption: "need a room", Icon: Hourglass },
    { label: "Free Beds", value: freeBeds, caption: "available to allot", Icon: BedSingle },
  ];

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: "unallocated", label: "Waiting", count: counts.unallocated },
    { id: "allocated", label: "Allotted", count: counts.allocated },
    { id: "all", label: "All", count: counts.total },
  ];

  return (
    <DashboardReveal ready={students !== null || error !== null} className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      <div>
        <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">Room Allotment</h1>
        <p className="mt-1 text-[13px] font-medium text-heading/55">Assign, move or vacate student rooms. Capacity is checked for you.</p>
        <nav aria-label="Breadcrumb" className="mt-1.5">
          <ol className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
            <li><Link href={HOME} className="transition-colors hover:text-primary">Dashboard</Link></li>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <li><Link href={`${HOME}/rooms`} className="transition-colors hover:text-primary">Rooms</Link></li>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <li aria-current="page" className="text-heading/70">Allotment</li>
          </ol>
        </nav>
      </div>

      <div data-reveal-group className="grid grid-cols-2 gap-3.5 xl:grid-cols-4 xl:gap-4">
        {stats.map(({ label, value, caption, Icon }) => (
          <div key={label} className="sa-dashboard-card sa-dashboard-card--stat relative overflow-hidden rounded-[22px] border border-white/60 bg-white/70 p-4 backdrop-blur-[20px] xl:p-5">
            <span aria-hidden className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-primary/10 blur-xl" />
            <div className="relative flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">{label}</p>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary"><Icon className="h-4 w-4" /></span>
            </div>
            <p data-count className="relative mt-3 text-2xl font-bold tracking-tight text-heading xl:text-[28px]">{students ? value : "—"}</p>
            <p className="relative mt-1.5 truncate text-[12px] font-medium text-heading/50">{caption}</p>
          </div>
        ))}
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-[13px] font-semibold text-rose-600">
          {error}
          <button type="button" onClick={() => setReloadKey((k) => k + 1)} className="btn btn-glass btn-sm">Try again</button>
        </div>
      )}

      <div data-reveal-group className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] xl:gap-5">
        {/* Step 1: student */}
        <DashboardCard
          title="1 · Choose a student"
          subtitle="Students waiting for a room are shown first"
          icon={<Users className="h-[18px] w-[18px]" />}
          className="sa-dashboard-card sa-dashboard-card--pearl"
          bodyClassName="px-[15px] pb-4 pt-4 sm:px-[19px]"
        >
          <div className="flex flex-col gap-3">
            <div role="tablist" aria-label="Students" className="flex gap-1 rounded-xl border border-slate-200/80 bg-white/70 p-1">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] font-semibold transition-colors",
                    tab === t.id ? "bg-primary text-white shadow-sm" : "text-heading/60 hover:text-primary"
                  )}
                >
                  {t.label}
                  <span className={cn("rounded-full px-1.5 text-[10.5px]", tab === t.id ? "bg-white/25" : "bg-heading/[0.06]")}>{t.count}</span>
                </button>
              ))}
            </div>
            <label className="relative block">
              <span className="sr-only">Search students</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search name, register number or room"
                maxLength={80}
                className="w-full rounded-xl border border-slate-200/80 bg-white/80 py-2.5 pl-9 pr-3 text-[13px] font-medium text-heading placeholder:text-heading/40 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </label>

            {!students ? (
              <div aria-busy="true" className="flex flex-col gap-2">
                {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-slate-200/50" />)}
              </div>
            ) : students.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-10 text-center">
                <CheckCircle2 className="h-7 w-7 text-emerald-500" />
                <p className="text-[14px] font-semibold text-heading">
                  {tab === "unallocated" && !search ? "Everyone has a room" : "No students found"}
                </p>
                <p className="text-[12.5px] font-medium text-heading/50">
                  {tab === "unallocated" && !search ? "Switch to Allotted to move a student." : "Try another name or register number."}
                </p>
              </div>
            ) : (
              <DashboardSwap id={`${tab}|${search}`}>
                <ul data-rows className="oasys-scrollbar flex max-h-[560px] flex-col gap-2 overflow-y-auto pr-1">
                  {students.map((s) => {
                    const active = selected?.id === s.id;
                    return (
                      <li key={s.id}>
                        <button
                          type="button"
                          onClick={() => pick(s)}
                          aria-pressed={active}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-2xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                            active
                              ? "border-primary/40 bg-primary/[0.08] shadow-[0_10px_26px_-16px_rgba(110,66,245,0.7)]"
                              : "border-white/70 bg-white/70 hover:border-primary/20 hover:bg-white"
                          )}
                        >
                          <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold", active ? "bg-primary text-white" : "bg-primary/10 text-primary")}>
                            {initials(s.fullName)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13.5px] font-bold text-heading">{s.fullName}</span>
                            <span className="block truncate text-[12px] font-medium text-heading/50">
                              {[s.registerNumber, s.department, s.year].filter(Boolean).join(" · ") || "No details"}
                            </span>
                          </span>
                          <span
                            className={cn(
                              "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold",
                              s.roomNumber ? "bg-emerald-500/10 text-emerald-600" : "bg-amber-500/10 text-amber-600"
                            )}
                          >
                            {s.roomNumber ?? "No room"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </DashboardSwap>
            )}
          </div>
        </DashboardCard>

        {/* Step 2: room */}
        <div ref={roomsRef} className="scroll-mt-24">
          <DashboardCard
            title="2 · Choose a room"
            subtitle={rooms ? `${rooms.length} rooms with free beds` : "Loading rooms"}
            icon={<BedDouble className="h-[18px] w-[18px]" />}
            className="sa-dashboard-card sa-dashboard-card--pearl"
            bodyClassName="px-[15px] pb-4 pt-4 sm:px-[19px]"
          >
            <div className="flex flex-col gap-4">
              {/* Selected student */}
              {selected ? (
                <div className="att-rise flex flex-col gap-3 rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/[0.07] to-white/60 p-4 sm:flex-row sm:items-center">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-light to-primary-dark text-[15px] font-bold text-white shadow-[0_10px_24px_-10px_rgba(110,66,245,0.8)]">
                    {initials(selected.fullName)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-bold text-heading">{selected.fullName}</p>
                    <p className="truncate text-[12.5px] font-medium text-heading/55">
                      {selected.roomNumber ? `Now in room ${selected.roomNumber}${selected.hostelBlock ? ` · ${selected.hostelBlock}` : ""}` : "Waiting for a room"}
                    </p>
                  </div>
                  {selected.roomNumber && (
                    <button type="button" onClick={() => setConfirmVacate(true)} disabled={busy} className="btn btn-glass btn-sm hover:border-rose-300 hover:text-rose-600">
                      <LogOut className="h-3.5 w-3.5" />
                      Vacate room
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-3 rounded-2xl border border-dashed border-primary/30 bg-white/50 p-4 text-[13px] font-medium text-heading/55">
                  <Users className="h-5 w-5 shrink-0 text-primary" />
                  Pick a student on the left to allot or move them.
                </div>
              )}

              {/* Block chips */}
              {blocks.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {["all", ...blocks].map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBlock(b)}
                      aria-pressed={block === b}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-colors",
                        block === b ? "border-primary bg-primary text-white" : "border-white/70 bg-white/70 text-heading/65 hover:border-primary/30"
                      )}
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      {b === "all" ? "All blocks" : b}
                    </button>
                  ))}
                </div>
              )}

              {/* Rooms */}
              {!rooms ? (
                <div aria-busy="true" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200/50" />)}
                </div>
              ) : shownRooms.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center">
                  <DoorOpen className="h-7 w-7 text-primary" />
                  <p className="text-[14px] font-semibold text-heading">No free beds here</p>
                  <p className="text-[12.5px] font-medium text-heading/50">Try another block, or ask the Super Admin to add rooms.</p>
                </div>
              ) : (
                <div role="radiogroup" aria-label="Rooms with free beds" className="oasys-scrollbar grid max-h-[400px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
                  {shownRooms.map((room) => {
                    const active = roomNumber === room.roomNumber;
                    const free = room.capacity - room.occupied;
                    return (
                      <button
                        key={room.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => setRoomNumber(active ? null : room.roomNumber)}
                        className={cn(
                          "flex flex-col gap-2 rounded-2xl border p-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                          active
                            ? "border-primary bg-primary text-white shadow-[0_12px_28px_-14px_rgba(110,66,245,0.9)]"
                            : "border-white/70 bg-white/75 hover:-translate-y-0.5 hover:border-primary/25"
                        )}
                      >
                        <span className="flex items-center justify-between gap-1">
                          <span className={cn("text-[16px] font-bold", active ? "text-white" : "text-heading")}>{room.roomNumber}</span>
                          {active && <CheckCircle2 className="att-pop h-4 w-4" />}
                        </span>
                        <span className={cn("text-[11px] font-medium", active ? "text-white/80" : "text-heading/50")}>
                          {room.hostelBlock} · Floor {formatFloor(room.floor)}
                        </span>
                        <span className="flex gap-1" aria-hidden>
                          {Array.from({ length: room.capacity }, (_, i) => (
                            <span
                              key={i}
                              className={cn(
                                "h-1.5 flex-1 rounded-full",
                                i < room.occupied ? (active ? "bg-white/40" : "bg-primary/40") : active ? "bg-white" : "bg-emerald-400"
                              )}
                            />
                          ))}
                        </span>
                        <span className={cn("text-[11.5px] font-semibold", active ? "text-white" : "text-emerald-600")}>
                          {free} {free === 1 ? "bed" : "beds"} free
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Action */}
              <div className="flex flex-col gap-2 border-t border-heading/[0.06] pt-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-[12.5px] font-medium text-heading/55">
                  {selected && chosenRoom
                    ? `${selected.fullName} → Room ${chosenRoom.roomNumber} (${chosenRoom.hostelBlock})`
                    : !selected
                      ? "Choose a student first."
                      : "Now choose a room with a free bed."}
                </p>
                <button
                  type="button"
                  onClick={() => chosenRoom && send(chosenRoom.roomNumber)}
                  disabled={!selected || !chosenRoom || busy}
                  className="btn btn-primary w-full sm:w-auto"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowRight className="h-4 w-4" />}
                  {selected?.roomNumber ? "Move Student" : "Allot Room"}
                </button>
              </div>
            </div>
          </DashboardCard>
        </div>
      </div>

      {confirmVacate && selected && (
        <Modal
          title="Vacate room?"
          description={`${selected.fullName} · Room ${selected.roomNumber}`}
          icon={<LogOut className="h-[18px] w-[18px]" />}
          onClose={() => setConfirmVacate(false)}
        >
          <p className="text-[13px] font-medium text-heading/65">
            {selected.fullName} will be removed from room {selected.roomNumber} and will be told by notification. The bed becomes free for another student.
          </p>
          <div className="mt-4 flex gap-2.5">
            <button type="button" data-autofocus onClick={() => setConfirmVacate(false)} className="btn btn-glass flex-1">Cancel</button>
            <button type="button" onClick={() => send(null)} disabled={busy} className="btn btn-danger flex-1">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Vacate
            </button>
          </div>
        </Modal>
      )}
      <Toast toast={toast} onDismiss={dismiss} />
    </DashboardReveal>
  );
}
