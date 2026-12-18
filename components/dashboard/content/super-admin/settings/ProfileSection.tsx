"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { UserRound } from "lucide-react";

import { InputField } from "@/components/InputField";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { CARD_BODY, PRIMARY_BUTTON, sendSettings, type Notify } from "@/components/dashboard/content/super-admin/settings/shared";
import { USER_UPDATED_EVENT } from "@/hooks/useCurrentUser";
import { profileSchema, type ProfileInput } from "@/lib/settings-validation";

export interface Profile {
  fullName: string;
  email: string;
  phone: string;
}

export function ProfileSection({
  profile,
  notify,
  apiBase = "/api/super-admin",
  title = "Admin Profile",
}: {
  profile: Profile;
  notify: Notify;
  apiBase?: string;
  title?: string;
}) {
  const {
    register,
    handleSubmit,
    reset,
    setError,
    watch,
    formState: { errors, isSubmitting, isDirty, defaultValues },
  } = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema, undefined, { raw: true }),
    defaultValues: { ...profile, currentPassword: "" },
  });

  const emailChanged = (watch("email") ?? "").trim().toLowerCase() !== defaultValues?.email;

  const save = handleSubmit(async ({ currentPassword, ...values }) => {
    if (emailChanged && !currentPassword) {
      setError("currentPassword", { message: "Enter your current password to change your email." });
      return;
    }
    const result = await sendSettings<{ profile: Profile }>(
      `${apiBase}/settings/profile`,
      "PATCH",
      emailChanged ? { ...values, currentPassword } : values
    );
    if (!result.ok) {
      if (result.field) setError(result.field as keyof ProfileInput, { message: result.message });
      notify("error", result.message);
      return;
    }
    reset({ ...result.data.profile, currentPassword: "" });
    window.dispatchEvent(new Event(USER_UPDATED_EVENT)); // refreshes the top bar name
    notify("success", "Profile updated successfully.");
  });

  return (
    <DashboardCard
      title={title}
      subtitle="Your name and contact details"
      icon={<UserRound className="h-[18px] w-[18px]" />}
      className="sa-dashboard-card sa-dashboard-card--pearl"
      bodyClassName={CARD_BODY}
    >
      <form onSubmit={save} noValidate className="flex flex-col gap-3">
        <InputField label="Full Name" iconSrc="/assets/icons/user.svg" autoComplete="name" error={errors.fullName?.message} {...register("fullName")} />
        <InputField label="Email" iconSrc="/assets/icons/mail.svg" type="email" autoComplete="email" error={errors.email?.message} {...register("email")} />
        <InputField label="Phone Number (optional)" iconSrc="/assets/icons/phone.svg" type="tel" autoComplete="tel" error={errors.phone?.message} {...register("phone")} />
        {emailChanged && (
          <>
            <InputField
              label="Current Password"
              iconSrc="/assets/icons/lock.svg"
              isPassword
              autoComplete="current-password"
              error={errors.currentPassword?.message}
              {...register("currentPassword")}
            />
            <p className="text-[12px] font-medium text-heading/55">
              You will sign in with the new email. Your password is needed to confirm this change.
            </p>
          </>
        )}
        <button type="submit" disabled={!isDirty || isSubmitting} className={`${PRIMARY_BUTTON} sm:self-end`}>
          {isSubmitting ? "Saving..." : "Save Profile"}
        </button>
      </form>
    </DashboardCard>
  );
}
