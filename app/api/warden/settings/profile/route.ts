// PATCH /api/warden/settings/profile — the Warden's own name, email and phone.
import { profileHandler } from "@/lib/settings-server";

export const PATCH = profileHandler("warden");
