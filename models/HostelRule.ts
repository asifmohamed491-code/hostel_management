// The ONE hostel-wide Rules & Regulations collection. Deliberately no block,
// room or student field: every Warden manages, and every Student reads, the same rules.
import { Schema, Types, model, models, type Model } from "mongoose";

export const RULE_CATEGORY_IDS = [
  "timings",
  "attendance",
  "discipline",
  "cleanliness",
  "visitors",
  "leave",
  "safety",
  "property",
  "prohibited",
] as const;

export interface IHostelRule {
  title: string;
  /** Lower-case, single-spaced title, used for duplicate detection. */
  titleKey: string;
  category: (typeof RULE_CATEGORY_IDS)[number];
  description: string;
  priority: "normal" | "important";
  status: "draft" | "published";
  /** YYYY-MM-DD or null. */
  effectiveDate: string | null;
  createdBy: Types.ObjectId;
  updatedBy: Types.ObjectId;
  /** Bumped on every change; a stale write is refused. */
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const hostelRuleSchema = new Schema<IHostelRule>(
  {
    title: { type: String, required: true, trim: true, maxlength: 100 },
    titleKey: { type: String, required: true },
    category: { type: String, enum: RULE_CATEGORY_IDS, required: true },
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    priority: { type: String, enum: ["normal", "important"], default: "normal" },
    status: { type: String, enum: ["draft", "published"], default: "draft" },
    effectiveDate: { type: String, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    version: { type: Number, default: 1 },
  },
  { timestamps: true }
);

// One title per category (compared after normalising case and spacing).
hostelRuleSchema.index({ category: 1, titleKey: 1 }, { unique: true });
// Student list: published rules by category. Warden list: newest changes first.
hostelRuleSchema.index({ status: 1, category: 1, createdAt: 1 });
hostelRuleSchema.index({ updatedAt: -1 });

export const HostelRule: Model<IHostelRule> =
  (models.HostelRule as Model<IHostelRule>) || model<IHostelRule>("HostelRule", hostelRuleSchema);
