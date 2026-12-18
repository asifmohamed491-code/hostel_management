"use client";

// SuperAdminRoomDirectory.tsx — the "Rooms" page: summary cards, filters,
// directory and pagination from GET /api/super-admin/rooms?page=..., plus
// Add / View / Edit / Delete. Every change re-fetches from the database.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BedDouble,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  DoorClosed,
  DoorOpen,
  Plus,
  RotateCcw,
  Search,
  UserCheck,
  UserX,
} from "lucide-react";

import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { RoomDeleteModal } from "@/components/dashboard/content/super-admin/rooms/RoomDeleteModal";
import { RoomDirectoryList, type RoomAction } from "@/components/dashboard/content/super-admin/rooms/RoomDirectoryList";
import {
  RoomFormModal,
  type RoomFormValues,
  type RoomSubmitError,
} from "@/components/dashboard/content/super-admin/rooms/RoomFormModal";
import { RoomViewModal } from "@/components/dashboard/content/super-admin/rooms/RoomViewModal";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import {
  ROOM_FILTER_OPTIONS,
  ROOM_PAGE_SIZE,
  type RoomDirectoryResponse,
  type RoomRow,
  type RoomStatusFilter,
} from "@/lib/hostel-rooms";
import { STAFF_SCOPE, type StaffScope } from "@/lib/staff-scope";

const GLASS_BUTTON =
  "btn btn-glass btn-sm";

const PRIMARY_BUTTON =
  "btn btn-primary";

const SELECT =
  "sa-student-action-btn w-full appearance-none rounded-xl border border-slate-200/80 bg-white/80 py-2 pl-3 pr-8 text-[12.5px] font-medium text-heading " +
  "backdrop-blur-md focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30";

const DEFAULT_FILTERS = { query: "", block: "all", status: "all" as RoomStatusFilter };

type ModalState = { type: "add" } | { type: RoomAction; room: RoomRow } | null;

async function readMessage(res: Response): Promise<string> {
  const body = await res.json().catch(() => null);
  return typeof body?.message === "string" ? body.message : "Something went wrong. Please try again.";
}

function StateMessage({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">{icon}</span>
      <div>
        <p className="text-[15px] font-semibold text-heading">{title}</p>
        <p className="mt-1 max-w-sm text-[12.5px] font-medium text-heading/50">{description}</p>
      </div>
      {children}
    </div>
  );
}

/**
 * The Super Admin manages rooms (add / edit / delete); the Warden sees the same
 * directory read-only and manages who lives where on the Allotment page.
 */
export function SuperAdminRoomDirectory({ scope = "super_admin" }: { scope?: StaffScope }) {
  const { api, home } = STAFF_SCOPE[scope];
  const canManage = scope === "super_admin";
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [search, setSearch] = useState(""); // debounced copy of filters.query
  const [page, setPage] = useState(1);
  const [data, setData] = useState<RoomDirectoryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isFetching, setIsFetching] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [modal, setModal] = useState<ModalState>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(filters.query.trim()), 300);
    return () => clearTimeout(timer);
  }, [filters.query]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setIsFetching(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(ROOM_PAGE_SIZE),
          query: search,
          block: filters.block,
          status: filters.status,
        });
        const res = await fetch(`${api}/rooms?${params.toString()}`, {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(await readMessage(res));
        const body = (await res.json()) as RoomDirectoryResponse;
        setData(body);
        if (body.page !== page) setPage(body.page); // server clamps an out-of-range page
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Unable to load rooms. Please try again.");
      } finally {
        if (!controller.signal.aborted) setIsFetching(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [search, filters.block, filters.status, page, reloadKey, api]);

  function updateFilters(patch: Partial<typeof DEFAULT_FILTERS>) {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  }

  function resetFilters() {
    setFilters(DEFAULT_FILTERS);
    setSearch("");
    setPage(1);
  }

  const refresh = () => setReloadKey((k) => k + 1);
  const closeModal = useCallback(() => setModal(null), []);
  const dismissToast = useCallback(() => setToast(null), []);

  function finish(message: string) {
    setModal(null);
    setToast({ id: Date.now(), type: "success", message });
    refresh();
  }

  function showError(message: string) {
    setToast({ id: Date.now(), type: "error", message });
  }

  async function saveRoom(values: RoomFormValues, room?: RoomRow): Promise<RoomSubmitError | null> {
    try {
      const res = await fetch(room ? `/api/super-admin/rooms/${room.id}` : "/api/super-admin/rooms", {
        method: room ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(values),
      });
      if (!res.ok) {
        const message = await readMessage(res);
        showError(message);
        const field: RoomSubmitError["field"] = /capacity/i.test(message)
          ? "capacity"
          : /floor/i.test(message)
            ? "floor"
            : /number/i.test(message)
              ? "roomNumber"
              : /block/i.test(message)
                ? "hostelBlock"
                : undefined;
        return { message, field };
      }
      if (!room) resetFilters(); // so the new room isn't hidden by old filters
      finish(`Room ${values.roomNumber} ${room ? "updated" : "created"} successfully.`);
      return null;
    } catch {
      const message = "Something went wrong. Please try again.";
      showError(message);
      return { message };
    }
  }

  async function deleteRoom(room: RoomRow): Promise<string | null> {
    try {
      const res = await fetch(`/api/super-admin/rooms/${room.id}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) {
        const message = await readMessage(res);
        showError(message);
        refresh(); // occupancy may have changed since the list loaded
        return message;
      }
      finish(`Room ${room.roomNumber} deleted successfully.`);
      return null;
    } catch {
      return "Something went wrong. Please try again.";
    }
  }

  const failed = error !== null;
  const ready = !failed && data !== null;
  const active = filters.query !== "" || filters.block !== "all" || filters.status !== "all";
  const total = data?.total ?? 0;
  const startOffset = data ? (data.page - 1) * data.limit : 0;
  const show = (value: number | undefined) => (ready ? (value ?? 0) : "—");

  const summaryCards = [
    { label: "Total Rooms", value: show(data?.summary.total), caption: "across all blocks", Icon: DoorClosed },
    { label: "Available Rooms", value: show(data?.summary.available), caption: "no students assigned", Icon: DoorOpen },
    { label: "Occupied Rooms", value: show(data?.summary.occupied), caption: "one or more students", Icon: UserCheck },
    { label: "Full Rooms", value: show(data?.summary.full), caption: "no free beds", Icon: UserX },
  ];

  return (
    <DashboardReveal ready={ready || failed} className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">{canManage ? "Rooms" : "All Rooms"}</h1>
          <p className="mt-1 text-[13px] font-medium text-heading/55">
            {canManage ? "Manage hostel rooms and bed capacity." : "Every hostel room, its beds and who lives there."}
          </p>
          <nav aria-label="Breadcrumb" className="mt-1.5">
            <ol className="flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
              <li>
                <Link href={home} className="transition-colors hover:text-primary">
                  Dashboard
                </Link>
              </li>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <li aria-current="page" className="text-heading/70">
                Rooms
              </li>
            </ol>
          </nav>
        </div>
        {canManage ? (
          <button type="button" onClick={() => setModal({ type: "add" })} disabled={!data} className={PRIMARY_BUTTON}>
            <Plus className="h-4 w-4" />
            Add Room
          </button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Link href={`${home}/rooms/vacant`} className="btn btn-glass">
              <DoorOpen className="h-4 w-4" />
              Vacant Rooms
            </Link>
            <Link href={`${home}/rooms/allotment`} className={PRIMARY_BUTTON}>
              <UserCheck className="h-4 w-4" />
              Room Allotment
            </Link>
          </div>
        )}
      </div>

      <div data-reveal-group className="grid grid-cols-2 gap-3.5 xl:grid-cols-4 xl:gap-4">
        {summaryCards.map(({ label, value, caption, Icon }) => (
          <div
            key={label}
            className="group relative flex flex-col justify-between overflow-hidden rounded-[22px] sa-dashboard-card sa-dashboard-card--stat border border-white/60 bg-white/70 p-4 backdrop-blur-[20px] transition-all duration-300 ease-out hover:-translate-y-1 hover:border-white hover:shadow-xl xl:p-5"
          >
            <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-primary/10 blur-xl transition-all duration-500 group-hover:scale-150 group-hover:bg-primary/15" />
            <div className="relative z-10 flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-heading/45 xl:text-[11.5px]">{label}</p>
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </span>
            </div>
            <p data-count className="relative z-10 mt-3 text-2xl font-bold tracking-tight text-heading xl:text-[28px]">{value}</p>
            <p className="relative z-10 mt-2 truncate text-[12px] font-medium text-heading/50">{caption}</p>
          </div>
        ))}
      </div>

      <DashboardCard
        title="Room Directory"
        subtitle={
          ready
            ? `Showing ${total} of ${data.summary.total} ${data.summary.total === 1 ? "room" : "rooms"}`
            : failed
              ? "Unable to load rooms"
              : "Loading rooms"
        }
        icon={<BedDouble className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="px-[15px] pb-4 pt-4 sm:px-[19px] sm:pb-5"
      >
        <div className="flex flex-col gap-4">
          <label className="relative block w-full">
            <span className="sr-only">Search by room number</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-heading/40" />
            <input
              type="search"
              value={filters.query}
              onChange={(e) => updateFilters({ query: e.target.value })}
              placeholder="Search by room number"
              maxLength={30}
              className="sa-student-action-btn w-full rounded-xl border border-slate-200/80 bg-white/80 py-2.5 pl-9 pr-3 text-[13px] font-medium text-heading backdrop-blur-md placeholder:text-heading/40 focus:border-primary/40 focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </label>

          <div className="grid grid-cols-2 items-end gap-2.5 sm:grid-cols-3 xl:grid-cols-[repeat(2,minmax(0,16rem))_auto]">
            {[
              {
                id: "block",
                label: "Hostel Block",
                options: [
                  { value: "all", label: "All Blocks" },
                  ...(data?.blocks ?? []).map((b) => ({ value: b, label: b })),
                ],
              },
              { id: "status", label: "Room Status", options: ROOM_FILTER_OPTIONS },
            ].map((field) => (
              <label key={field.id} className="min-w-0">
                <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-heading/45">
                  {field.label}
                </span>
                <span className="relative block">
                  <select
                    value={filters[field.id as "block" | "status"]}
                    onChange={(e) => updateFilters({ [field.id]: e.target.value })}
                    className={SELECT}
                  >
                    {field.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-heading/50" />
                </span>
              </label>
            ))}
            <button type="button" onClick={resetFilters} disabled={!active} className={`${GLASS_BUTTON} col-span-2 sm:col-span-1`}>
              <RotateCcw className="h-3.5 w-3.5" />
              Reset filters
            </button>
          </div>

          <div aria-live="polite" className={ready && isFetching ? "opacity-60 transition-opacity" : "transition-opacity"}>
            {failed ? (
              <StateMessage icon={<AlertTriangle className="h-5 w-5" />} title="Couldn't load rooms" description={error}>
                <button type="button" onClick={refresh} className={GLASS_BUTTON}>
                  Try again
                </button>
              </StateMessage>
            ) : !data ? (
              <div aria-busy="true" aria-label="Loading rooms" className="flex flex-col gap-2.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="h-14 animate-pulse rounded-2xl bg-slate-200/50" />
                ))}
              </div>
            ) : data.summary.total === 0 ? (
              <StateMessage
                icon={<DoorOpen className="h-5 w-5" />}
                title="No rooms yet"
                description={canManage ? "Use Add Room to create the first one." : "The Super Admin has not added any rooms yet."}
              />
            ) : total === 0 ? (
              <StateMessage
                icon={<Search className="h-5 w-5" />}
                title="No rooms match your filters"
                description="Try a different room number, block or status, or reset the filters."
              />
            ) : (
              <>
                <DashboardSwap id={`${page}|${search}|${JSON.stringify(filters)}`} ready={!isFetching}>
                <RoomDirectoryList
                  rooms={data.rooms}
                  startIndex={startOffset + 1}
                  onAction={(type, room) => setModal({ type, room })}
                  actions={canManage ? undefined : ["view"]}
                />
                </DashboardSwap>
                <div className="mt-4 flex flex-col items-center justify-between gap-3 border-t border-heading/[0.06] pt-4 sm:flex-row">
                  <p className="text-[12.5px] font-medium text-heading/50">
                    Showing {startOffset + 1}–{startOffset + data.rooms.length} of {total}
                  </p>
                  {data.totalPages > 1 && (
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setPage(data.page - 1)} disabled={data.page <= 1} className={GLASS_BUTTON}>
                        <ChevronLeft className="h-3.5 w-3.5" />
                        Previous
                      </button>
                      <span className="px-1 text-[12.5px] font-semibold text-heading/60">
                        {data.page} / {data.totalPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPage(data.page + 1)}
                        disabled={data.page >= data.totalPages}
                        className={GLASS_BUTTON}
                      >
                        Next
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </DashboardCard>

      {modal?.type === "add" && (
        <RoomFormModal
          mode="add"
          blockOptions={data?.blocks ?? []}
          takenRoomNumbers={[]}
          onClose={closeModal}
          onSubmit={(values) => saveRoom(values)}
        />
      )}
      {modal?.type === "edit" && (
        <RoomFormModal
          key={modal.room.id}
          mode="edit"
          room={modal.room}
          blockOptions={data?.blocks ?? []}
          takenRoomNumbers={[]}
          onClose={closeModal}
          onSubmit={(values) => saveRoom(values, modal.room)}
        />
      )}
      {modal?.type === "view" && <RoomViewModal room={modal.room} onClose={closeModal} apiBase={api} />}
      {modal?.type === "delete" && (
        <RoomDeleteModal room={modal.room} onClose={closeModal} onConfirm={() => deleteRoom(modal.room)} />
      )}
      <Toast toast={toast} onDismiss={dismissToast} />
    </DashboardReveal>
  );
}
