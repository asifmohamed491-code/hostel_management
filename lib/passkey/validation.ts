// lib/passkey/validation.ts
//
// zod schemas for every passkey request body / query string / path parameter. Bodies are
// `.strict()`: unknown fields are rejected, so a client cannot smuggle in fields such as
// `status`, `studentId` or `approved` (approval state is never taken from the client).
import { z } from "zod";
import { PasskeyServiceError } from "@/lib/passkey/errors";

const OBJECT_ID_RE = /^[a-f0-9]{24}$/i;

export const objectIdSchema = z.string().regex(OBJECT_ID_RE, "Invalid id.");

export function isObjectIdString(value: unknown): value is string {
  return typeof value === "string" && OBJECT_ID_RE.test(value);
}

const idVerifiedSchema = z.literal(true, {
  errorMap: () => ({ message: "Confirm that you verified the student's college ID." }),
});
const noteSchema = z
  .string()
  .trim()
  .max(300, "Note is too long.")
  .optional()
  .transform((value) => value || undefined);
const reasonSchema = z.string().trim().min(3, "Give a reason (at least 3 characters).").max(300, "Reason is too long.");

export const authorizeBodySchema = z
  .object({
    purpose: z.enum(["initial", "recovery"]).default("initial"),
    idVerified: idVerifiedSchema,
    note: noteSchema,
  })
  .strict();

export const replaceBodySchema = z
  .object({ reason: reasonSchema, idVerified: idVerifiedSchema, note: noteSchema })
  .strict();

export const reasonBodySchema = z.object({ reason: reasonSchema }).strict();

export const registerVerifyBodySchema = z
  .object({ challengeId: objectIdSchema, response: z.record(z.unknown()) })
  .strict();

export const authenticateOptionsBodySchema = z
  .object({ qrToken: z.string().trim().min(1, "QR code is required to mark attendance.").max(500, "Invalid QR token.") })
  .strict();

export const passkeyAssertionPayloadSchema = z
  .object({ challengeId: objectIdSchema, response: z.record(z.unknown()) })
  .strict();

const emptyToUndefined = (value: string | undefined) => (value ? value : undefined);

export const overviewQuerySchema = z.object({
  q: z.string().trim().max(100).optional().transform(emptyToUndefined),
  filter: z.enum(["all", "approved", "pending", "not_enrolled", "authorized", "revoked", "rejected"]).default("all"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const historyQuerySchema = z.object({
  studentId: objectIdSchema.optional(),
  category: z.enum(["all", "registration", "revocation", "attendance"]).default("all"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export function parseWith<S extends z.ZodTypeAny>(schema: S, value: unknown): z.infer<S> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new PasskeyServiceError("INVALID_REQUEST", 400, result.error.issues[0]?.message ?? "Invalid request.");
  }
  return result.data;
}

export function parseObjectId(value: unknown): string {
  return parseWith(objectIdSchema, value);
}
