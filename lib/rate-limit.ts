// lib/rate-limit.ts
//
// MongoDB-backed fixed-window rate limiter (see models/RateLimitBucket.ts for why it is not
// in-memory). Each call atomically increments the counter for the current window with a single
// findOneAndUpdate upsert, so concurrent requests cannot slip past the limit.
//
// FAILS CLOSED: if the database call throws, the error propagates and the caller must refuse the
// request - it must never treat "limiter unavailable" as "allowed".
import { RateLimitBucket } from "@/models/RateLimitBucket";

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  limit: number;
  remaining: number;
  retryAfterSec: number;
}

/** Start/end (ms since epoch) of the fixed window containing `nowMs`. Pure - unit tested. */
export function computeWindow(nowMs: number, windowMs: number): { start: number; end: number } {
  const start = Math.floor(nowMs / windowMs) * windowMs;
  return { start, end: start + windowMs };
}

const MAX_KEY_LENGTH = 200;
const BUCKET_GRACE_MS = 60_000;

export async function consumeRateLimit(options: {
  key: string;
  limit: number;
  windowMs: number;
  now?: Date;
}): Promise<RateLimitResult> {
  const { key, limit, windowMs } = options;
  if (!key || key.length > MAX_KEY_LENGTH) {
    throw new TypeError("Invalid rate limit key.");
  }
  if (!Number.isInteger(limit) || limit < 1 || !Number.isInteger(windowMs) || windowMs < 1000) {
    throw new TypeError("Invalid rate limit configuration.");
  }

  const nowMs = (options.now ?? new Date()).getTime();
  const { start, end } = computeWindow(nowMs, windowMs);
  const bucketId = `${key}:${start}`;

  let bucket: { count: number } | null = null;
  // Two first-ever requests can race on the upsert; the loser gets a duplicate-key error and
  // simply retries (the document now exists, so the retry is a plain atomic $inc).
  for (let attempt = 0; attempt < 3 && !bucket; attempt++) {
    try {
      bucket = await RateLimitBucket.findOneAndUpdate(
        { _id: bucketId },
        {
          $inc: { count: 1 },
          $setOnInsert: { expiresAt: new Date(end + BUCKET_GRACE_MS) },
        },
        { upsert: true, new: true }
      ).lean();
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error ? (error as { code: number }).code : 0;
      if (code !== 11000 || attempt === 2) throw error;
    }
  }
  if (!bucket) {
    throw new Error("Rate limiter unavailable.");
  }

  const count = bucket.count;
  return {
    allowed: count <= limit,
    count,
    limit,
    remaining: Math.max(0, limit - count),
    retryAfterSec: Math.max(1, Math.ceil((end - nowMs) / 1000)),
  };
}

/**
 * Best-effort client address from the proxy headers (Vercel sets x-forwarded-for). Only ever used
 * as a coarse backstop key and in audit logs - never as proof of identity.
 */
export function getClientIp(headers: Pick<Headers, "get">): string {
  const forwarded = headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  const candidate = first || headers.get("x-real-ip")?.trim() || "unknown";
  return candidate.slice(0, 64);
}
