// POST /api/student/settings/password — change the student's own password.
import { passwordHandler } from "@/lib/settings-server";

export const POST = passwordHandler("student");
