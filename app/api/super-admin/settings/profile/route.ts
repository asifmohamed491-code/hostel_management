// PATCH /api/super-admin/settings/profile — update own name, email and phone.
// Changing the email (the sign-in name) also requires the current password.
import { profileHandler } from "@/lib/settings-server";

export const PATCH = profileHandler("super_admin");
