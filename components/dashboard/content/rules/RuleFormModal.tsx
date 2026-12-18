"use client";

import { Select } from "@/components/ThemedSelect";
import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ScrollText } from "lucide-react";
import { z } from "zod";

import { FIELD, GLASS, PRIMARY } from "@/components/dashboard/content/rules/RulesParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import type { RuleInput } from "@/hooks/useRules";
import { RULE_CATEGORIES, type Rule } from "@/lib/rules";

const schema = z.object({
  title: z.string().trim().min(1, "Enter the rule title").max(100, "Title must be 100 characters or less"),
  category: z.string().refine((v) => RULE_CATEGORIES.some((c) => c.id === v), "Select a category"),
  description: z.string().trim().min(1, "Enter the rule description").max(1000, "Description must be 1000 characters or less"),
  priority: z.enum(["normal", "important"]),
  status: z.enum(["draft", "published"]),
  effectiveDate: z.string(),
});

type Values = z.infer<typeof schema>;

interface Props {
  rule?: Rule;
  onClose: () => void;
  /** Resolves to an error (with the field it belongs to, if any), or null once saved. */
  onSave: (input: RuleInput) => Promise<{ message: string; field?: string } | null>;
}

export function RuleFormModal({ rule, onClose, onSave }: Props) {
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: rule?.title ?? "",
      category: rule?.category ?? "",
      description: rule?.description ?? "",
      priority: rule?.priority ?? "normal",
      status: rule?.status ?? "draft",
      effectiveDate: rule?.effectiveDate ?? "",
    },
  });

  const submit = handleSubmit(async (values) => {
    if (saving) return;
    setSaving(true);
    setFailure(null);
    const error = await onSave({ ...values, effectiveDate: values.effectiveDate || null });
    if (!error) return; // the page closes the dialog
    setSaving(false);
    if (error.field && error.field in values) setError(error.field as keyof Values, { message: error.message });
    else setFailure(error.message);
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
    <Modal
      title={rule ? "Edit Rule" : "Add Rule"}
      description="Published rules are visible to all students."
      icon={<ScrollText className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-3">
        {field("title", "Rule Title", <input className={FIELD} maxLength={120} {...register("title")} />)}
        {field(
          "category",
          "Category",
          <Select className={FIELD} {...register("category")}>
            <option value="">Select a category</option>
            {RULE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        )}
        {field("description", "Description", <textarea rows={4} className={FIELD} {...register("description")} />)}
        <div className="grid grid-cols-2 gap-3">
          {field(
            "priority",
            "Priority",
            <Select className={FIELD} {...register("priority")}>
              <option value="normal">Normal</option>
              <option value="important">Important</option>
            </Select>
          )}
          {field(
            "status",
            "Status",
            <Select className={FIELD} {...register("status")}>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
            </Select>
          )}
        </div>
        {field("effectiveDate", "Effective Date (optional)", <input type="date" className={FIELD} {...register("effectiveDate")} />)}
        {failure && (
          <p role="alert" className="text-[12px] font-medium text-red-500">
            {failure}
          </p>
        )}
        <div className="flex gap-2.5">
          <button type="button" onClick={onClose} className={`${GLASS} flex-1`}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={`${PRIMARY} flex-1 disabled:opacity-60`}>
            {saving ? "Saving..." : "Save Rule"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
