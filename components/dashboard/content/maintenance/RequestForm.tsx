"use client";

// One form for both roles. A Student's location is fixed from their profile; a
// Warden picks any block (or Hostel-wide) and an optional room.
import { Select } from "@/components/ThemedSelect";
import { useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { FIELD, GLASS, PRIMARY } from "@/components/dashboard/content/maintenance/MaintenanceParts";
import { HOSTEL_WIDE, MAINT_CATEGORIES, type MaintCategory, type MaintPriority } from "@/lib/maintenance";

const schema = z.object({
  title: z.string().trim().min(1, "Enter the issue title").max(100, "Title must be 100 characters or less"),
  category: z.string().refine((v) => (MAINT_CATEGORIES as readonly string[]).includes(v), "Select a category"),
  description: z.string().trim().min(1, "Describe the issue").max(1000, "Description must be 1000 characters or less"),
  priority: z.enum(["normal", "urgent"]),
  block: z.string().min(1, "Select a hostel block"),
  room: z.string().trim().max(20, "Room number is too long"),
});
type Values = z.infer<typeof schema>;

export interface RequestValues {
  /** Identifies this form, so a repeated submit creates only one request. */
  clientToken: string;
  title: string;
  category: MaintCategory;
  description: string;
  priority: MaintPriority;
  block: string;
  room: string | null;
}

interface Props {
  /** Student: a fixed block and room. Warden: blocks to choose from. */
  fixed?: { block: string; room: string };
  blocks?: string[];
  submitLabel: string;
  onCancel?: () => void;
  /** Resolves to an error message, or null once saved. */
  onSubmit: (values: RequestValues) => Promise<string | null>;
}

export function RequestForm({ fixed, blocks = [], submitLabel, onCancel, onSubmit }: Props) {
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const token = useRef(crypto.randomUUID());
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { title: "", category: "", description: "", priority: "normal", block: fixed?.block ?? "", room: fixed?.room ?? "" },
  });

  const submit = handleSubmit(async (values) => {
    if (sending) return; // repeated clicks submit only once
    setSending(true);
    setFailure(null);
    const error = await onSubmit({
      ...values,
      clientToken: token.current,
      category: values.category as MaintCategory,
      block: fixed?.block ?? values.block,
      room: (fixed?.room ?? values.room) || null,
    });
    if (error) {
      setFailure(error);
      setSending(false);
    }
  });

  const field = (name: keyof Values, label: string, control: React.ReactNode) => (
    <label className="flex flex-col gap-1 text-[12px] font-semibold text-heading/90">
      {label}
      {control}
      {errors[name] && (
        <span role="alert" className="text-[11px] font-medium text-red-500">
          {errors[name]?.message}
        </span>
      )}
    </label>
  );

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-3">
      {field("title", "Issue Title", <input className={FIELD} maxLength={120} {...register("title")} />)}
      {field(
        "category",
        "Category",
        <Select className={FIELD} {...register("category")}>
          <option value="">Select a category</option>
          {MAINT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
      )}
      {field("description", "Description", <textarea rows={4} className={FIELD} {...register("description")} />)}
      {fixed ? (
        <div className="rounded-xl border border-slate-200/80 bg-white/60 px-3 py-2.5 text-[12.5px] font-medium text-heading/70">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-heading/45">Location (from your profile)</span>
          {fixed.block || "Block not recorded"}
          {fixed.room ? `, Room ${fixed.room}` : ""}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {field(
            "block",
            "Hostel Block",
            <Select className={FIELD} {...register("block")}>
              <option value="">Select a block</option>
              <option value={HOSTEL_WIDE}>{HOSTEL_WIDE}</option>
              {blocks.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </Select>
          )}
          {field("room", "Room / Location (optional)", <input className={FIELD} placeholder="e.g. A-101 or Corridor" {...register("room")} />)}
        </div>
      )}
      {field(
        "priority",
        "Priority",
        <Select className={FIELD} {...register("priority")}>
          <option value="normal">Normal</option>
          <option value="urgent">Urgent</option>
        </Select>
      )}
      {failure && (
        <p role="alert" className="text-[12px] font-medium text-red-500">
          {failure}
        </p>
      )}
      <div className="flex gap-2.5">
        {onCancel && (
          <button type="button" onClick={onCancel} className={`${GLASS} flex-1`}>
            Cancel
          </button>
        )}
        <button type="submit" disabled={sending} className={`${PRIMARY} flex-1 disabled:opacity-60`}>
          {sending ? "Submitting..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
