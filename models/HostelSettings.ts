// models/HostelSettings.ts
//
// Hostel-wide attendance settings, edited by wardens on the Settings page.
// One document (key "default"); missing values fall back to the defaults in
// lib/hostel-settings.ts, so nothing needs a migration.
import { Schema, model, models, type Document, type Model } from "mongoose";

export interface IHostelSettings extends Document {
  key: string;
  /** How long a generated attendance QR stays valid. */
  qrValidityMinutes?: number;
  /** "HH:MM" (IST). Attendance marked after this time is recorded as late; empty = never late. */
  lateAfter?: string;
  updatedBy?: Schema.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const hostelSettingsSchema = new Schema<IHostelSettings>(
  {
    key: { type: String, required: true, unique: true, default: "default" },
    qrValidityMinutes: { type: Number, min: 15, max: 720 },
    lateAfter: { type: String, trim: true, match: /^([01]\d|2[0-3]):[0-5]\d$|^$/ },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

export const HostelSettings: Model<IHostelSettings> =
  (models.HostelSettings as Model<IHostelSettings>) ||
  model<IHostelSettings>("HostelSettings", hostelSettingsSchema);

export default HostelSettings;
