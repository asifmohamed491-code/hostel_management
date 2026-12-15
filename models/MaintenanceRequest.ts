// ONE global maintenance collection. Every Warden manages every request (no block
// restriction); a Student reaches only the requests they created.
import { Schema, Types, model, models, type Model } from "mongoose";

export const MAINT_CATEGORIES = ["Electrical", "Plumbing", "Furniture", "Cleaning", "Internet / Network", "Bathroom", "Room Maintenance", "Other"] as const;
export const MAINT_STATUSES = ["submitted", "in_progress", "resolved", "rejected", "cancelled"] as const;

export type MaintStatusValue = (typeof MAINT_STATUSES)[number];

export interface IMaintenanceHistory {
  action: "created" | "status" | "remarks";
  from: MaintStatusValue | null;
  to: MaintStatusValue;
  by: Types.ObjectId;
  byName: string;
  byRole: "student" | "warden";
  note?: string;
  at: Date;
}

export interface IMaintenanceRequest {
  /** Numeric part of the reference, unique; requestId is "MR-<seq>". */
  seq: number;
  requestId: string;
  title: string;
  category: (typeof MAINT_CATEGORIES)[number];
  description: string;
  priority: "normal" | "urgent";
  status: MaintStatusValue;
  /** A block name, or "Hostel-wide". */
  block: string;
  room: string | null;
  createdBy: Types.ObjectId;
  creatorRole: "student" | "warden";
  /** The Student's user id (same as createdBy), only for Student-created requests. */
  student: Types.ObjectId | null;
  /** Name and register number as they were when the request was created. */
  creatorName: string;
  creatorRegisterNumber: string | null;
  remarks: string | null;
  rejectionReason: string | null;
  resolutionNote: string | null;
  lastUpdatedBy: Types.ObjectId;
  history: IMaintenanceHistory[];
  completedAt: Date | null;
  /** Bumped on every change; a stale write is refused. */
  version: number;
  /** Per-user token from the form; a repeated submit returns the first request. */
  clientToken?: string;
  createdAt: Date;
  updatedAt: Date;
}

const historySchema = new Schema<IMaintenanceHistory>(
  {
    action: { type: String, enum: ["created", "status", "remarks"], required: true },
    from: { type: String, enum: MAINT_STATUSES, default: null },
    to: { type: String, enum: MAINT_STATUSES, required: true },
    by: { type: Schema.Types.ObjectId, ref: "User", required: true },
    byName: { type: String, required: true },
    byRole: { type: String, enum: ["student", "warden"], required: true },
    note: { type: String, maxlength: 500 },
    at: { type: Date, required: true },
  },
  { _id: false }
);

const maintenanceSchema = new Schema<IMaintenanceRequest>(
  {
    seq: { type: Number, required: true, unique: true },
    requestId: { type: String, required: true, unique: true },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    category: { type: String, enum: MAINT_CATEGORIES, required: true },
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    priority: { type: String, enum: ["normal", "urgent"], default: "normal" },
    status: { type: String, enum: MAINT_STATUSES, default: "submitted" },
    block: { type: String, required: true, trim: true, maxlength: 60 },
    room: { type: String, default: null, trim: true, maxlength: 20 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    creatorRole: { type: String, enum: ["student", "warden"], required: true },
    student: { type: Schema.Types.ObjectId, ref: "User", default: null },
    creatorName: { type: String, required: true },
    creatorRegisterNumber: { type: String, default: null },
    remarks: { type: String, default: null, maxlength: 500 },
    rejectionReason: { type: String, default: null, maxlength: 500 },
    resolutionNote: { type: String, default: null, maxlength: 500 },
    lastUpdatedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    history: { type: [historySchema], default: [] },
    completedAt: { type: Date, default: null },
    version: { type: Number, default: 1 },
    clientToken: { type: String },
  },
  { timestamps: true }
);

maintenanceSchema.index({ status: 1, createdAt: -1 }); // Warden open list
maintenanceSchema.index({ status: 1, completedAt: -1 }); // Warden history
maintenanceSchema.index({ createdBy: 1, createdAt: -1 }); // a Student's own requests
maintenanceSchema.index({ createdAt: -1 }); // Reports: date range, newest first
maintenanceSchema.index({ category: 1 });
maintenanceSchema.index({ priority: 1 });
maintenanceSchema.index({ block: 1 });
// A repeated submit of the same form creates only one request.
maintenanceSchema.index({ createdBy: 1, clientToken: 1 }, { unique: true, partialFilterExpression: { clientToken: { $type: "string" } } });

export const MaintenanceRequest: Model<IMaintenanceRequest> =
  (models.MaintenanceRequest as Model<IMaintenanceRequest>) || model<IMaintenanceRequest>("MaintenanceRequest", maintenanceSchema);
