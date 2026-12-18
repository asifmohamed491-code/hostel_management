// Zod schemas shared by the Settings forms and APIs. Password and phone rules
// are the project's existing ones (lib/validation.ts).
import { z } from "zod";

import { resetPasswordApiSchema, wardenUpdateSchema } from "@/lib/validation";

const fullName = wardenUpdateSchema.shape.fullName;
const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Email is required")
  .max(254, "Email is too long")
  .email("Enter a valid email address");
/** Optional for a Super Admin; when given it follows the existing phone rule. */
const phone = z
  .string()
  .trim()
  .superRefine((value, ctx) => {
    if (value === "") return;
    const result = wardenUpdateSchema.shape.phone.safeParse(value);
    if (!result.success) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: result.error.issues[0]?.message });
    }
  });

// .strict(): extra keys such as "role" are rejected, not ignored.
export const profileSchema = z
  .object({
    fullName,
    email,
    phone,
    /** Required by the API only when the email changes. */
    currentPassword: z.string().max(200).optional(),
  })
  .strict();

const newPassword = resetPasswordApiSchema.shape.password.refine(
  // bcrypt ignores everything after 72 bytes.
  (value) => new TextEncoder().encode(value).length <= 72,
  "Password is too long"
);

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required").max(200),
    newPassword,
    confirmPassword: z.string().min(1, "Please confirm your new password"),
  })
  .strict()
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "New password must be different from the current one",
    path: ["newPassword"],
  });

export const notificationPreferencesSchema = z
  .object({ studentAttendance: z.boolean(), attendanceSession: z.boolean() })
  .strict();

export const wardenNotificationPreferencesSchema = z
  .object({ studentAttendance: z.boolean(), foodFeedback: z.boolean() })
  .strict();

export const studentNotificationPreferencesSchema = z
  .object({
    attendanceSession: z.boolean(),
    attendanceReceipt: z.boolean(),
    roomUpdates: z.boolean(),
    feedbackReplies: z.boolean(),
  })
  .strict();

/** Students manage only their phone; name, email and register number belong to the hostel office. */
export const studentContactSchema = z.object({ phone }).strict();

/** Warden Settings -> Attendance. lateAfter "" switches late marking off. */
export const attendanceSettingsSchema = z
  .object({
    qrValidityMinutes: z.number().int().min(15, "At least 15 minutes").max(720, "At most 12 hours"),
    lateAfter: z
      .string()
      .trim()
      .regex(/^(([01]\d|2[0-3]):[0-5]\d)?$/, "Use a 24-hour time such as 07:30"),
  })
  .strict();

export type ProfileInput = z.input<typeof profileSchema>;
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;
