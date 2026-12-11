"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { KeyRound } from "lucide-react";

import { InputField } from "@/components/InputField";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { RoomModal as ConfirmModal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import { CARD_BODY, PRIMARY_BUTTON, sendSettings, type Notify } from "@/components/dashboard/content/super-admin/settings/shared";
import { changePasswordSchema, type ChangePasswordInput } from "@/lib/settings-validation";

const EMPTY: ChangePasswordInput = { currentPassword: "", newPassword: "", confirmPassword: "" };

export function PasswordSection({ notify }: { notify: Notify }) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<ChangePasswordInput>({ resolver: zodResolver(changePasswordSchema), defaultValues: EMPTY });
  const [pending, setPending] = useState<ChangePasswordInput | null>(null);
  const [saving, setSaving] = useState(false);

  async function change() {
    if (!pending || saving) return;
    setSaving(true);
    const result = await sendSettings("/api/super-admin/settings/password", "POST", pending);
    setSaving(false);
    setPending(null);
    if (!result.ok) {
      if (result.field) setError(result.field as keyof ChangePasswordInput, { message: result.message });
      notify("error", result.message);
      return;
    }
    reset(EMPTY);
    notify("success", "Password changed successfully.");
  }

  const fields = [
    { name: "currentPassword", label: "Current Password", autoComplete: "current-password" },
    { name: "newPassword", label: "New Password", autoComplete: "new-password" },
    { name: "confirmPassword", label: "Confirm New Password", autoComplete: "new-password" },
  ] as const;

  return (
    <DashboardCard
      title="Change Password"
      subtitle="At least 8 characters, one uppercase letter and one number"
      icon={<KeyRound className="h-[18px] w-[18px]" />}
      className="sa-dashboard-card sa-dashboard-card--lilac"
      bodyClassName={CARD_BODY}
    >
      <form onSubmit={handleSubmit((values) => setPending(values))} noValidate className="flex flex-col gap-3">
        {fields.map((field) => (
          <InputField
            key={field.name}
            label={field.label}
            iconSrc="/assets/icons/lock.svg"
            isPassword
            autoComplete={field.autoComplete}
            error={errors[field.name]?.message}
            {...register(field.name)}
          />
        ))}
        <button type="submit" disabled={saving} className={`${PRIMARY_BUTTON} sm:self-end`}>
          Change Password
        </button>
      </form>

      {pending && (
        <ConfirmModal
          title="Change password?"
          description="Use the new password the next time you sign in."
          icon={<KeyRound className="h-[18px] w-[18px]" />}
          onClose={() => {
            if (!saving) setPending(null);
          }}
        >
          <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={() => setPending(null)}
              disabled={saving}
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-200/80 bg-white/80 px-4 py-2.5 text-[13px] font-semibold text-heading/70"
            >
              Cancel
            </button>
            <button type="button" data-autofocus onClick={change} disabled={saving} className={`${PRIMARY_BUTTON} flex-1`}>
              {saving ? "Changing..." : "Yes, change it"}
            </button>
          </div>
        </ConfirmModal>
      )}
    </DashboardCard>
  );
}
