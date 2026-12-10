"use client";

// RoomDeleteModal.tsx — delete confirmation. A room with students shows why it
// can't be deleted; the API enforces the same rule and its message is shown.
import { useState } from "react";
import { Trash2 } from "lucide-react";

import { RoomModal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import type { RoomRow } from "@/lib/hostel-rooms";

const BUTTON =
  "inline-flex flex-1 items-center justify-center rounded-xl px-4 py-2.5 text-[13px] font-semibold " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-60";

interface RoomDeleteModalProps {
  room: RoomRow;
  onClose: () => void;
  /** Returns an error message, or null once the room is deleted. */
  onConfirm: () => Promise<string | null>;
}

export function RoomDeleteModal({ room, onClose, onConfirm }: RoomDeleteModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blocked = room.occupied > 0;

  async function confirm() {
    setDeleting(true);
    setError(null);
    const failure = await onConfirm();
    if (failure) {
      setError(failure);
      setDeleting(false);
    }
  }

  return (
    <RoomModal
      title={blocked ? "Room can't be deleted" : "Delete Room"}
      description={`Room ${room.roomNumber} in ${room.hostelBlock}`}
      icon={<Trash2 className="h-[18px] w-[18px]" />}
      onClose={() => {
        if (!deleting) onClose();
      }}
    >
      <p className="text-[13px] font-medium text-heading/70">
        {blocked
          ? `${room.occupied} ${room.occupied === 1 ? "student is" : "students are"} assigned to this room. Reassign them before deleting it.`
          : "This permanently removes the room. This action cannot be undone."}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-xs font-medium text-red-500">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-col-reverse gap-2.5 sm:flex-row">
        <button
          type="button"
          data-autofocus
          onClick={onClose}
          disabled={deleting}
          className={`${BUTTON} border border-slate-200/80 bg-white/80 text-heading/70 hover:text-heading`}
        >
          {blocked ? "Close" : "Cancel"}
        </button>
        {!blocked && (
          <button type="button" onClick={confirm} disabled={deleting} className={`${BUTTON} bg-red-600 text-white hover:bg-red-700`}>
            {deleting ? "Deleting..." : "Delete Room"}
          </button>
        )}
      </div>
    </RoomModal>
  );
}
