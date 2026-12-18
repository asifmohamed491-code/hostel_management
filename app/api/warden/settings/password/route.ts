// POST /api/warden/settings/password — the Warden changes their own password.
import { passwordHandler } from "@/lib/settings-server";

export const POST = passwordHandler("warden");
