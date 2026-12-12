"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { ScrollText } from "lucide-react";
import { z } from "zod";

import { FIELD, GLASS, PRIMARY } from "@/components/dashboard/content/rules/RulesParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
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
  rules: Rule[];
  rule?: Rule;
  onClose: () => void;
  onSave: (rule: Rule) => void;
}

export function RuleFormModal({ rules, rule, onClose, onSave }: Props) {
  const [saving, setSaving] = useState(false);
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

  const submit = handleSubmit((values) => {
    if (saving) return;
    const duplicate = rules.some(
      (r) => r.id !== rule?.id && r.category === values.category && r.title.trim().toLowerCase() === values.title.toLowerCase()
    );
    if (duplicate) return setError("title", { message: "A rule with this title already exists in this category." });
    setSaving(true);
    onSave({
      ...values,
      category: values.category as Rule["category"],
      effectiveDate: values.effectiveDate || null,
      id: rule?.id ?? `rule-${Date.now()}`,
      updatedAt: new Date().toISOString(),
    });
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
          <select className={FIELD} {...register("category")}>
            <option value="">Select a category</option>
            {RULE_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        )}
        {field("description", "Description", <textarea rows={4} className={FIELD} {...register("description")} />)}
        <div className="grid grid-cols-2 gap-3">
          {field(
            "priority",
            "Priority",
            <select className={FIELD} {...register("priority")}>
              <option value="normal">Normal</option>
              <option value="important">Important</option>
            </select>
          )}
          {field(
            "status",
            "Status",
            <select className={FIELD} {...register("status")}>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
            </select>
          )}
        </div>
        {field("effectiveDate", "Effective Date (optional)", <input type="date" className={FIELD} {...register("effectiveDate")} />)}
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
