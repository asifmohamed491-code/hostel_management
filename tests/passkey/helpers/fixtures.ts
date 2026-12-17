// tests/passkey/helpers/fixtures.ts
import "./test-env";
import { NextRequest } from "next/server";
import { User, type UserRole } from "../../../models/User";
import { generateToken } from "../../../lib/jwt";
import { AUTH_COOKIE_NAME } from "../../../lib/jwt";
import { ORIGIN } from "./test-env";

let counter = 0;
const rand = () => Math.random().toString(36).slice(2, 8);

/** Inserts a user directly (insertMany skips the bcrypt hook - these accounts never log in). */
export async function makeUser(role: UserRole, overrides: Record<string, unknown> = {}) {
  counter++;
  const [doc] = await User.insertMany([
    {
      fullName: `${role} ${counter}`,
      email: `${role}${counter}.${rand()}@example.edu`,
      password: "not-a-real-hash",
      role,
      registerNumber: `REG${counter}${rand()}`.toUpperCase(),
      roomNumber: String(100 + counter),
      hostelBlock: "A",
      ...overrides,
    },
  ]);
  if (!doc) throw new Error("fixture user was not created");
  return doc;
}

export const tokenFor = (user: { _id: { toString(): string }; role: UserRole }, roleOverride?: UserRole) =>
  generateToken({ userId: user._id.toString(), role: roleOverride ?? user.role });

export interface CallOptions {
  method?: string;
  token?: string;
  body?: unknown;
  rawBody?: string;
  /** `undefined` → the allowed origin, `null` → send no Origin header, string → that origin */
  origin?: string | null;
  query?: Record<string, string>;
  headers?: Record<string, string>;
}

export function buildRequest(path: string, options: CallOptions = {}): NextRequest {
  const url = new URL(`${ORIGIN}${path}`);
  for (const [key, value] of Object.entries(options.query ?? {})) url.searchParams.set(key, value);

  const headers: Record<string, string> = { "x-forwarded-for": "203.0.113.7", ...options.headers };
  const method = options.method ?? "GET";
  const origin = options.origin === undefined ? ORIGIN : options.origin;
  if (origin !== null && method !== "GET") headers.origin = origin;
  if (options.token) headers.cookie = `${AUTH_COOKIE_NAME}=${options.token}`;

  let body: string | undefined;
  if (options.rawBody !== undefined) body = options.rawBody;
  else if (options.body !== undefined) body = JSON.stringify(options.body);
  if (body !== undefined) headers["content-type"] = "application/json";

  return new NextRequest(url, { method, headers, body });
}
