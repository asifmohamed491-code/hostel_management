// RoomDirectoryList.tsx — table on xl screens, stacked cards below. Cell and
// card styling follows the Warden Report list.
import { Eye, Pencil, Trash2 } from "lucide-react";

import { RoomStatusBadge } from "@/components/dashboard/content/super-admin/rooms/RoomCard";
import { cn } from "@/lib/cn";
import { formatFloor, getRoomStatus, type RoomRow } from "@/lib/hostel-rooms";

const ACTION_BUTTON =
  "sa-student-action-btn inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 p-2 " +
  "text-[12.5px] font-semibold text-heading/70 backdrop-blur-md transition-all duration-200 hover:border-primary/40 hover:bg-white hover:text-heading " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50";

const CELL =
  "sa-student-action-btn border-y border-slate-200/80 bg-white/80 px-3 py-3 text-[12.5px] font-medium text-heading/75 transition-colors group-hover:bg-white";

export type RoomAction = "view" | "edit" | "delete";

const ACTIONS = [
  { id: "view", label: "View", Icon: Eye },
  { id: "edit", label: "Edit", Icon: Pencil },
  { id: "delete", label: "Delete", Icon: Trash2 },
] as const;

interface RoomDirectoryListProps {
  rooms: RoomRow[];
  /** Serial number of the first row on this page. */
  startIndex: number;
  onAction: (action: RoomAction, room: RoomRow) => void;
}

function RowActions({
  room,
  onAction,
  labelled = false,
}: {
  room: RoomRow;
  onAction: RoomDirectoryListProps["onAction"];
  labelled?: boolean;
}) {
  return (
    <div className="flex items-center justify-end gap-1.5">
      {ACTIONS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          onClick={() => onAction(id, room)}
          aria-label={`${label} room ${room.roomNumber}`}
          title={label}
          className={cn(ACTION_BUTTON, labelled && "flex-1", id === "delete" && "hover:border-red-300 hover:text-red-600")}
        >
          <Icon className="h-3.5 w-3.5" />
          {labelled && label}
        </button>
      ))}
    </div>
  );
}

export function RoomDirectoryList({ rooms, startIndex, onAction }: RoomDirectoryListProps) {
  const rows = rooms.map((room, i) => ({
    room,
    serial: startIndex + i,
    available: Math.max(0, room.capacity - room.occupied),
  }));

  return (
    <>
      <div className="oasys-scrollbar hidden overflow-x-auto xl:block">
        <table className="w-full min-w-[880px] border-separate border-spacing-y-2 text-left">
          <thead>
            <tr className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">
              {["S.No", "Room Number", "Hostel Block", "Floor", "Capacity", "Occupied Beds", "Available Beds", "Status"].map((h) => (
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
            {rows.map(({ room, serial, available }) => (
              <tr key={room.id} className="group">
                <td className={`${CELL} w-14 rounded-l-2xl border-l tabular-nums text-heading/60`}>{serial}</td>
                <td className={`${CELL} text-[13px] font-semibold text-heading`}>{room.roomNumber}</td>
                <td className={CELL}>{room.hostelBlock}</td>
                <td className={CELL}>{formatFloor(room.floor)}</td>
                <td className={`${CELL} tabular-nums`}>{room.capacity}</td>
                <td className={`${CELL} tabular-nums`}>{room.occupied}</td>
                <td className={`${CELL} tabular-nums`}>{available}</td>
                <td className={CELL}>
                  <RoomStatusBadge status={getRoomStatus(room)} />
                </td>
                <td className={`${CELL} rounded-r-2xl border-r`}>
                  <RowActions room={room} onAction={onAction} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul data-rows className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:hidden">
        {rows.map(({ room, serial, available }) => (
          <li
            key={room.id}
            className="sa-student-action-btn flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-3.5 backdrop-blur-md"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-heading">{room.roomNumber}</p>
                <p className="truncate text-[12px] font-medium text-heading/50">{room.hostelBlock}</p>
              </div>
              <RoomStatusBadge status={getRoomStatus(room)} />
            </div>
            <dl className="grid grid-cols-3 gap-x-3 gap-y-2 border-t border-heading/[0.06] pt-3 text-[12px]">
              {[
                ["S.No", serial],
                ["Floor", formatFloor(room.floor)],
                ["Capacity", room.capacity],
                ["Occupied", room.occupied],
                ["Available", available],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="font-medium text-heading/45">{label}</dt>
                  <dd className="mt-0.5 truncate font-semibold tabular-nums text-heading/80">{value}</dd>
                </div>
              ))}
            </dl>
            <RowActions room={room} onAction={onAction} labelled />
          </li>
        ))}
      </ul>
    </>
  );
}
