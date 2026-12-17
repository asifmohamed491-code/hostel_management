// models/RateLimitBucket.ts
//
// Fixed-window counters for lib/rate-limit.ts. The app runs on Vercel serverless functions, where
// an in-memory limiter would reset on every cold start and is not shared between instances, so the
// counters live in MongoDB. `_id` is "<key>:<windowStart>"; a TTL index removes finished windows.
import { Schema, model, models, type Model } from "mongoose";

export interface IRateLimitBucket {
  _id: string;
  count: number;
  expiresAt: Date;
}

const rateLimitBucketSchema = new Schema<IRateLimitBucket>(
  {
    _id: { type: String, required: true },
    count: { type: Number, required: true, default: 0 },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  { versionKey: false }
);

export const RateLimitBucket: Model<IRateLimitBucket> =
  (models.RateLimitBucket as Model<IRateLimitBucket>) ||
  model<IRateLimitBucket>("RateLimitBucket", rateLimitBucketSchema);

export default RateLimitBucket;
