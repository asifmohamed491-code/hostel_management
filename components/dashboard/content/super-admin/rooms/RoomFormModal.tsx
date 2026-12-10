"use client";

// RoomFormModal.tsx
// ONE reusable modal for both "Add Room" and "Edit Room" (mode prop). Fields
// follow the Room model: Room Number, Hostel Block, Floor (optional) and Total
// Bed Capacity. The block is a dropdown when `blockOptions` is given (Rooms
// directory) and read-only otherwise (one block's View Rooms page).
//
// The parent performs the API call (POST / PATCH /api/super-admin/rooms) and
// returns a server error to show (duplicate number, capacity below the
// students already assigned, ...) or null on success.
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { BedDouble, Building2, ChevronDown, DoorOpen, Lock, Pencil } from "lucide-react";

import { InputField } from "@/components/InputField";
import { RoomModal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import { ROOM_CAPACITY_LIMITS, ROOM_FLOOR_LIMITS, type RoomRow } from "@/lib/hostel-rooms";

export interface RoomFormValues {
  roomNumber: string;
  capacity: number;
  floor: number | null;
  hostelBlock: string;
}

export interface RoomSubmitError {
  message: string;
  field?: "roomNumber" | "capacity" | "floor" | "hostelBlock";
}

interface FormFields {
  roomNumber: string;
  capacity: string;
  floor: string;
  hostelBlock: string;
}

interface RoomFormModalProps {
  mode: "add" | "edit";
  /** The fixed block (ignored when blockOptions is given). */
  blockName?: string;
  /** Blocks from the database; shows a Hostel Block dropdown. */
  blockOptions?: string[];
  /** Required in edit mode: the room being edited (pre-fills the form). */
  room?: RoomRow;
  /** Room numbers already in use, EXCLUDING the room being edited (instant client-side check; the server re-checks). */
  takenRoomNumbers: string[];
  onClose: () => void;
  onSubmit: (values: RoomFormValues) => Promise<RoomSubmitError | null>;
}

function buildSchema(takenRoomNumbers: string[], minCapacity: number) {
  const { min, max } = ROOM_CAPACITY_LIMITS;
  return z.object({
    hostelBlock: z.string().min(1, "Hostel block is required"),
    floor: z
      .string()
      .trim()
      .refine(
        (value) => value === "" || (/^\d+$/.test(value) && Number(value) <= ROOM_FLOOR_LIMITS.max),
        `Floor must be a whole number from ${ROOM_FLOOR_LIMITS.min} to ${ROOM_FLOOR_LIMITS.max}`
      ),
    roomNumber: z
      .string()
      .trim()
      .min(1, "Room number is required")
      .max(20, "Room number must be 20 characters or fewer")
      .regex(/^[A-Za-z0-9-]+$/, "Use only letters, numbers and hyphens")
      .refine(
        (value) => !takenRoomNumbers.some((n) => n.toLowerCase() === value.toLowerCase()),
        "A room with this number already exists"
      ),
    capacity: z
      .string()
      .trim()
      .min(1, "Total bed capacity is required")
      .superRefine((value, ctx) => {
        const issue = (message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message });
        if (!/^\d+$/.test(value)) return issue("Enter a whole number");
        const n = Number(value);
        if (n < min) return issue(`Capacity must be at least ${min}`);
        if (n > max) return issue(`Capacity can't be more than ${max}`);
        if (n < minCapacity) {
          return issue(
            `${minCapacity} ${minCapacity === 1 ? "student is" : "students are"} already assigned — capacity can't be lower`
          );
        }
      }),
  });
}

const PRIMARY_BUTTON =
  "inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-white " +
  "shadow-md shadow-primary/30 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/40 " +
  "active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-70";

const GLASS_BUTTON =
  "sa-student-action-btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-4 py-2.5 " +
  "text-[13px] font-semibold text-heading/70 backdrop-blur-md transition-all duration-200 hover:border-primary/40 hover:bg-white hover:text-heading " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-60";

export function RoomFormModal({
  mode,
  blockName = "",
  blockOptions,
  room,
  takenRoomNumbers,
  onClose,
  onSubmit,
}: RoomFormModalProps) {
  const isEdit = mode === "edit";
  const minCapacity = isEdit && room ? Math.max(1, room.occupied) : 1;
  const schema = useMemo(() => buildSchema(takenRoomNumbers, minCapacity), [takenRoomNumbers, minCapacity]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormFields>({
    resolver: zodResolver(schema),
    defaultValues: {
      roomNumber: isEdit && room ? room.roomNumber : "",
      capacity: isEdit && room ? String(room.capacity) : "4",
      floor: isEdit && room && room.floor != null ? String(room.floor) : "",
      hostelBlock: isEdit && room ? room.hostelBlock : blockName,
    },
  });

  async function submit(values: FormFields) {
    setFormError(null);
    setSubmitting(true);
    try {
      const failure = await onSubmit({
        roomNumber: values.roomNumber.trim(),
        capacity: Number(values.capacity),
        floor: values.floor.trim() === "" ? null : Number(values.floor),
        hostelBlock: values.hostelBlock,
      });
      if (failure) {
        if (failure.field) setError(failure.field, { message: failure.message });
        else setFormError(failure.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <RoomModal
      title={isEdit ? "Edit Room" : "Add Room"}
      description={
        isEdit
          ? `Update room details in ${room?.hostelBlock ?? blockName}`
          : blockOptions
            ? "Create a new room"
            : `Create a new room in ${blockName}`
      }
      icon={isEdit ? <Pencil className="h-[18px] w-[18px]" /> : <DoorOpen className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit(submit)} noValidate className="flex flex-col gap-3">
        <InputField
          label="Room Number"
          iconSrc="/assets/icons/room.svg"
          placeholder="e.g. A-105"
          autoComplete="off"
          data-autofocus
          error={errors.roomNumber?.message}
          {...register("roomNumber")}
        />

        {blockOptions ? (
          <div className="flex flex-col gap-1 text-left">
            <label htmlFor="room-hostel-block" className="text-[12px] font-semibold text-heading/90">
              Hostel Block
            </label>
            <div className="relative flex items-center rounded-xl border border-white/60 bg-white/60 px-3 focus-within:ring-2 focus-within:ring-primary/30">
              <Building2 className="mr-2 h-4 w-4 shrink-0 text-primary opacity-80" aria-hidden />
              <select
                id="room-hostel-block"
                aria-invalid={Boolean(errors.hostelBlock)}
                {...register("hostelBlock")}
                className="w-full appearance-none bg-transparent py-2.5 pr-6 text-[12.5px] font-medium text-heading focus:outline-none"
              >
                <option value="">Select a hostel block</option>
                {blockOptions.map((block) => (
                  <option key={block} value={block}>
                    {block}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-heading/50" aria-hidden />
            </div>
            {errors.hostelBlock ? (
              <p role="alert" className="text-xs font-medium text-red-500">
                {errors.hostelBlock.message}
              </p>
            ) : blockOptions.length === 0 ? (
              <p className="text-[11px] font-medium text-heading/45">
                No hostel blocks yet. Add one on the Hostel Blocks page first.
              </p>
            ) : isEdit && room && room.occupied > 0 ? (
              <p className="text-[11px] font-medium text-heading/45">
                The block can&apos;t be changed while students are assigned.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-1 text-left">
            <label htmlFor="room-hostel-block" className="text-[12px] font-semibold text-heading/90">
              Hostel Block
            </label>
            <div className="flex items-center rounded-xl border border-white/60 bg-white/30 px-3 py-2.5">
              <Building2 className="mr-2 h-4 w-4 shrink-0 text-primary opacity-80" aria-hidden />
              <input
                id="room-hostel-block"
                readOnly
                value={blockName}
                aria-describedby="room-hostel-block-help"
                className="w-full cursor-not-allowed truncate bg-transparent text-[12.5px] font-medium text-heading/70 focus:outline-none"
              />
              <Lock className="ml-1.5 h-3.5 w-3.5 shrink-0 text-heading/35" aria-hidden />
            </div>
            <p id="room-hostel-block-help" className="text-[11px] font-medium text-heading/45">
              {isEdit
                ? "A room's block can't be changed from this screen."
                : "New rooms are created in the block you're viewing."}
            </p>
          </div>
        )}

        <InputField
          label="Floor (optional)"
          iconSrc="/assets/icons/department.svg"
          placeholder="e.g. 1 (0 for ground floor)"
          inputMode="numeric"
          autoComplete="off"
          error={errors.floor?.message}
          {...register("floor")}
        />

        <div>
          <InputField
            label="Total Bed Capacity"
            iconSrc="/assets/icons/user.svg"
            placeholder="e.g. 4"
            inputMode="numeric"
            autoComplete="off"
            error={errors.capacity?.message}
            {...register("capacity")}
          />
          {isEdit && room && room.occupied > 0 && !errors.capacity && (
            <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-heading/45">
              <BedDouble className="h-3 w-3" aria-hidden />
              {room.occupied} {room.occupied === 1 ? "student is" : "students are"} assigned — the room number
              can&apos;t be changed while it has students.
            </p>
          )}
        </div>

        {formError && (
          <p role="alert" className="text-xs font-medium text-red-500">
            {formError}
          </p>
        )}

        <div className="mt-2 flex flex-col-reverse gap-2.5 sm:flex-row">
          <button type="button" onClick={onClose} disabled={submitting} className={GLASS_BUTTON}>
            Cancel
          </button>
          <button type="submit" disabled={submitting} className={PRIMARY_BUTTON}>
            {submitting ? "Saving..." : isEdit ? "Save Changes" : "Create Room"}
          </button>
        </div>
      </form>
    </RoomModal>
  );
}
