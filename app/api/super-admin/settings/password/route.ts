// POST /api/super-admin/settings/password — change own password. Hashing is
// done by the existing pre-save hook in models/User.ts.
import { passwordHandler } from "@/lib/settings-server";

export const POST = passwordHandler("super_admin");
