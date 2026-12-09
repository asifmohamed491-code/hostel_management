"use client";

// WardenEditModal.tsx — edit a warden's Full Name, Email Address, Phone Number
// and Assigned Hostel Block from the Warden Report.
//
// Backend: the EXISTING Manage Wardens API, no new route.
//   GET   /api/wardens/:id  -> current values + the hostel blocks that exist
//   PATCH /api/wardens/:id  -> validated, duplicate-email checked (409), block
//                              must exist, "" = Unassigned. Super Admin only;
//                              the target must have role "warden"; role and
//                              password are not accepted (strict schema).
// Validation: the same zod schema the server uses (lib/warden-edit-validation).
// The server's answer is always shown if it disagrees (409 -> email field, etc.).
// Success is reported only after the API confirmed the database update.
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, Building2, Loader2, Pencil } from "lucide-react";

import { InputField } from "@/components/InputField";
import { RoomModal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import { useWardenDetails, type WardenDetailsData } from "@/components/dashboard/content/super-admin/warden-report/useWardenDetails";
import { wardenEditSchema, type WardenEditSchema } from "@/lib/warden-edit-validation";

const PRIMARY_BUTTON =
  "inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-[13px] font-semibold text-white " +
  "shadow-md shadow-primary/30 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/40 " +
  "active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:cursor-not-allowed disabled:opacity-70 disabled:hover:translate-y-0";

const GLASS_BUTTON =
  "sa-student-action-btn inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-4 py-2.5 " +
  "text-[13px] font-semibold text-heading/70 backdrop-blur-md transition-all duration-200 hover:border-primary/40 hover:bg-white hover:text-heading " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:cursor-not-allowed disabled:opacity-60";

interface WardenEditModalProps {
  wardenId: string;
  wardenName: string;
  onClose: () => void;
  /** Called after the API confirmed the update; the parent refreshes the report. */
  onSaved: (message: string) => void;
  /** Called with a message when the save failed (shown as an error toast). */
  onFailed: (message: string) => void;
  /** The warden was deleted since the report loaded. */
  onNotFound: () => void;
}

export function WardenEditModal({ wardenId, wardenName, onClose, onSaved, onFailed, onNotFound }: WardenEditModalProps) {
  const { state, reload } = useWardenDetails(wardenId);
  const [saving, setSaving] = useState(false);

  const notFound = state.status === "error" && state.notFound;
  useEffect(() => {
    if (notFound) onNotFound();
  }, [notFound, onNotFound]);

  // Closing is blocked while a save is in flight, so a half-sent request can't be abandoned.
  const guardedClose = () => {
    if (!saving) onClose();
  };

  return (
    <RoomModal
      title="Edit Warden"
      description={`Update the details of ${state.status === "ready" ? state.data.warden.fullName : wardenName}`}
      icon={<Pencil className="h-[18px] w-[18px]" />}
      onClose={guardedClose}
    >
      {state.status === "loading" && (
        <div aria-busy="true" aria-label="Loading warden" className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-1.5">
              <div className="h-2.5 w-20 animate-pulse rounded bg-slate-200/60" />
              <div className="h-10 w-full animate-pulse rounded-xl bg-slate-200/50" />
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
          <div className="flex w-full flex-col-reverse gap-2.5 sm:flex-row">
            <button type="button" onClick={onClose} className={GLASS_BUTTON}>
              Close
            </button>
            <button type="button" onClick={reload} className={PRIMARY_BUTTON}>
              Try again
            </button>
          </div>
        </div>
      )}

      {state.status === "ready" && (
        <EditForm
          data={state.data}
          saving={saving}
          onSavingChange={setSaving}
          onClose={guardedClose}
          onSaved={onSaved}
          onFailed={onFailed}
          onNotFound={onNotFound}
        />
      )}
    </RoomModal>
  );
}

function EditForm({
  data,
  saving,
  onSavingChange,
  onClose,
  onSaved,
  onFailed,
  onNotFound,
}: {
  data: WardenDetailsData;
  saving: boolean;
  onSavingChange: (saving: boolean) => void;
  onClose: () => void;
  onSaved: (message: string) => void;
  onFailed: (message: string) => void;
  onNotFound: () => void;
}) {
  const { warden, availableBlocks } = data;
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const submittingRef = useRef(false); // synchronous guard: a double click can never send two requests

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isDirty },
  } = useForm<WardenEditSchema>({
    resolver: zodResolver(wardenEditSchema),
    defaultValues: {
      fullName: warden.fullName,
      email: warden.email,
      phone: warden.phone,
      hostelBlock: warden.hostelBlock,
    },
  });

  // The saved block stays selectable even if it no longer exists, so editing
  // only a name never silently clears it (same behaviour as the Edit Warden page).
  const savedBlockIsListed = !warden.hostelBlock || availableBlocks.includes(warden.hostelBlock);

  async function onSubmit(values: WardenEditSchema) {
    if (submittingRef.current) return;
    setFormError(null);
    setNotice(null);

    if (!isDirty) {
      setNotice("No changes to save.");
      return;
    }

    submittingRef.current = true;
    onSavingChange(true);
    try {
      const response = await fetch(`/api/wardens/${warden.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          fullName: values.fullName,
          email: values.email,
          phone: values.phone,
          hostelBlock: values.hostelBlock,
        }),
      });
      const body = await response.json().catch(() => null);

      if (!response.ok) {
        const message: string = body?.message ?? "Something went wrong. Please try again.";
        if (response.status === 404) {
          onNotFound();
          return;
        }
        // Show the server's message next to the field it is about.
        if (response.status === 409 || /email/i.test(message)) setError("email", { message });
        else if (/phone/i.test(message)) setError("phone", { message });
        else if (/full name/i.test(message)) setError("fullName", { message });
        else if (/hostel block/i.test(message)) setError("hostelBlock", { message });
        else setFormError(message);
        onFailed(message);
        return;
      }

      onSaved(`${body?.warden?.fullName ?? values.fullName} updated successfully.`);
    } catch {
      const message = "Something went wrong. Please try again.";
      setFormError(message);
      onFailed(message);
    } finally {
      submittingRef.current = false;
      onSavingChange(false);
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-3">
      <InputField
        label="Full Name"
        iconSrc="/assets/icons/user.svg"
        placeholder="Full name"
        autoComplete="name"
        data-autofocus
        disabled={saving}
        error={errors.fullName?.message}
        {...register("fullName")}
      />
      <InputField
        label="Email Address"
        iconSrc="/assets/icons/mail.svg"
        placeholder="email@oasys.edu.in"
        autoComplete="email"
        disabled={saving}
        error={errors.email?.message}
        {...register("email")}
      />
      <InputField
        label="Phone Number"
        iconSrc="/assets/icons/phone.svg"
        placeholder="Phone number"
        autoComplete="tel"
        disabled={saving}
        error={errors.phone?.message}
        {...register("phone")}
      />

      {/* Hostel Block — dropdown of the blocks that exist in MongoDB; "Unassigned" removes the assignment. */}
      <div className="flex flex-col gap-1 text-left">
        <label htmlFor="warden-edit-block" className="text-[12px] font-semibold text-heading/90">
          Assigned Hostel Block
        </label>
        <div
          className={
            "group relative flex items-center rounded-xl border border-white/60 bg-white/50 px-3 py-2.5 transition-all duration-300 " +
            "focus-within:border-primary/60 focus-within:bg-white/70 focus-within:shadow-glass" +
            (errors.hostelBlock ? " border-red-300 focus-within:border-red-400" : "")
          }
        >
          <Building2 size={16} className="mr-2 shrink-0 text-primary opacity-80" aria-hidden />
          <select
            id="warden-edit-block"
            disabled={saving}
            className="w-full bg-transparent text-[12.5px] font-medium text-heading focus:outline-none disabled:opacity-60"
            {...register("hostelBlock")}
          >
            <option value="">Unassigned</option>
            {!savedBlockIsListed && (
              <option value={warden.hostelBlock}>{warden.hostelBlock} (not in current blocks)</option>
            )}
            {availableBlocks.map((block) => (
              <option key={block} value={block}>
                {block}
              </option>
            ))}
          </select>
        </div>
        {errors.hostelBlock && <p className="text-[11px] font-medium text-red-500">{errors.hostelBlock.message}</p>}
      </div>

      <p className="text-[11.5px] font-medium text-heading/50">
        The role and password are not changed here.
      </p>

      {formError && (
        <p role="alert" className="text-xs font-medium text-red-500">
          {formError}
        </p>
      )}
      {notice && (
        <p role="status" className="text-xs font-medium text-heading/60">
          {notice}
        </p>
      )}

      <div className="mt-1 flex flex-col-reverse gap-2.5 sm:flex-row">
        <button type="button" onClick={onClose} disabled={saving} className={GLASS_BUTTON}>
          Cancel
        </button>
        <button type="submit" disabled={saving} aria-busy={saving} className={PRIMARY_BUTTON}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {saving ? "Saving..." : "Save Changes"}
        </button>
      </div>
    </form>
  );
}
