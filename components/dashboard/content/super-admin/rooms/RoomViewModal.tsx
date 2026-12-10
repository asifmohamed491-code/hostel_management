"use client";

// RoomViewModal.tsx — read-only room details. Loads the live room and its
// assigned students from GET /api/super-admin/rooms/:id/students.
import { useEffect, useState } from "react";
import { AlertTriangle, DoorOpen } from "lucide-react";

import { RoomStatusBadge } from "@/components/dashboard/content/super-admin/rooms/RoomCard";
import { RoomModal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import { formatFloor, getRoomStatus, type RoomRow, type RoomStudent } from "@/lib/hostel-rooms";

interface Details {
  room: {
    roomNumber: string;
    hostelBlock: string;
    capacity: number;
    floor: number | null;
    createdAt: string | null;
    updatedAt: string | null;
  };
  students: RoomStudent[];
}

const BUTTON =
  "sa-student-action-btn inline-flex w-full items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 px-4 py-2.5 " +
  "text-[13px] font-semibold text-heading/70 hover:border-primary/40 hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

function formatDate(value: string | null): string {
  return value
    ? new Date(value).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : "Not recorded";
}

export function RoomViewModal({ room, onClose }: { room: RoomRow; onClose: () => void }) {
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setError(null);
      try {
        const res = await fetch(`/api/super-admin/rooms/${room.id}/students`, {
          credentials: "include",
          cache: "no-store",
          signal: controller.signal,
        });
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message ?? "Unable to load this room. Please try again.");
        setDetails(body as Details);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setError(err instanceof Error ? err.message : "Unable to load this room. Please try again.");
      }
    }

    void load();
    return () => controller.abort();
  }, [room.id, reloadKey]);

  const live = details?.room;
  const occupied = details?.students.length ?? 0;

  return (
    <RoomModal
      title={`Room ${live?.roomNumber ?? room.roomNumber}`}
      description="Room details"
      icon={<DoorOpen className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        {error ? (
          <div className="flex flex-col items-center gap-3 py-6 text-center">
            <AlertTriangle className="h-6 w-6 text-primary" aria-hidden />
            <p role="alert" className="text-[13px] font-semibold text-heading">
              {error}
            </p>
            <button type="button" onClick={() => setReloadKey((k) => k + 1)} className={BUTTON}>
              Try again
            </button>
          </div>
        ) : !details || !live ? (
          <div aria-busy="true" aria-label="Loading room" className="h-[220px] animate-pulse rounded-2xl bg-slate-200/50" />
        ) : (
          <>
            <div className="flex justify-end">
              <RoomStatusBadge status={getRoomStatus({ capacity: live.capacity, occupied })} />
            </div>
            <dl className="grid grid-cols-2 gap-2">
              {[
                ["Hostel Block", live.hostelBlock],
                ["Floor", formatFloor(live.floor)],
                ["Capacity", live.capacity],
                ["Occupied Beds", occupied],
                ["Available Beds", Math.max(0, live.capacity - occupied)],
                ["Created", formatDate(live.createdAt)],
                ["Last Updated", formatDate(live.updatedAt)],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2">
                  <dt className="text-[11px] font-medium text-heading/45">{label}</dt>
                  <dd className="mt-0.5 break-words text-[13px] font-semibold text-heading">{value}</dd>
                </div>
              ))}
            </dl>

            <h3 className="mt-1 text-[13px] font-semibold text-heading">Assigned students</h3>
            {details.students.length === 0 ? (
              <p className="text-[12.5px] font-medium text-heading/50">No students are assigned to this room.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {details.students.map((s) => (
                  <li key={s.id} className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2">
                    <p className="truncate text-[13px] font-semibold text-heading">{s.fullName}</p>
                    <p className="text-[12px] font-medium text-heading/55">
                      {[s.registerNumber ?? "No register number", s.department, s.year].filter(Boolean).join(", ")}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <button type="button" onClick={onClose} className={BUTTON}>
          Close
        </button>
      </div>
    </RoomModal>
  );
}
