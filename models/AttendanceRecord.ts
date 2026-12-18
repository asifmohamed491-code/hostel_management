// models/AttendanceRecord.ts
//
// Individual attendance record for a student on a given date.
// Linked to the AttendanceSession that was active when marked.
// Unique compound index on (student + date) prevents duplicates.
import { Schema, model, models, type Model, type Document } from "mongoose";

export interface IAttendanceRecord extends Document {
  student: Schema.Types.ObjectId;
  studentName: string;
  registerNumber: string;
  department?: string;
  year?: string;
  hostelBlock?: string;
  roomNumber: string;
  date: string; // "YYYY-MM-DD"
  markedAt: Date;
  status: "present" | "late" | "absent";
  attendanceSession: Schema.Types.ObjectId;
  markingMethod?: "QR_GPS" | "GPS";
  passkeyVerified?: boolean;
  distanceFromHostel?: number;
  location?: {
    latitude: number;
    longitude: number;
    accuracy: number;
    distanceMeters: number;
  };
}

const attendanceRecordSchema = new Schema<IAttendanceRecord>(
  {
    student: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    studentName: {
      type: String,
      required: true,
      trim: true,
    },
    registerNumber: {
      type: String,
      default: "",
      trim: true,
    },
    department: {
      type: String,
      default: "",
      trim: true,
    },
    year: {
      type: String,
      default: "",
      trim: true,
    },
    hostelBlock: {
      type: String,
      default: "",
      trim: true,
    },
    roomNumber: {
      type: String,
      default: "",
      trim: true,
    },
    date: {
      type: String,
      required: true,
    },
    markedAt: {
      type: Date,
      default: Date.now,
    },
    status: {
      type: String,
      enum: ["present", "late", "absent"],
      default: "present",
    },
    attendanceSession: {
      type: Schema.Types.ObjectId,
      ref: "AttendanceSession",
      required: true,
    },
    markingMethod: {
      type: String,
      enum: ["QR_GPS", "GPS"],
      default: "QR_GPS",
    },
    passkeyVerified: {
      type: Boolean,
      default: false,
    },
    distanceFromHostel: {
      type: Number,
    },
    location: {
      latitude: { type: Number },
      longitude: { type: Number },
      accuracy: { type: Number },
      distanceMeters: { type: Number },
    },
  },
  { timestamps: true }
);

// Prevent duplicate: one record per student per day
attendanceRecordSchema.index({ student: 1, date: 1 }, { unique: true });
attendanceRecordSchema.index({ date: 1, status: 1 });
attendanceRecordSchema.index({ markedAt: -1 });

export const AttendanceRecord: Model<IAttendanceRecord> =
  (models.AttendanceRecord as Model<IAttendanceRecord>) ||
  model<IAttendanceRecord>("AttendanceRecord", attendanceRecordSchema);

export default AttendanceRecord;
