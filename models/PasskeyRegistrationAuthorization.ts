// models/PasskeyRegistrationAuthorization.ts
//
// A Warden's one-time permission for a specific student to register a passkey. Without an open
// (unconsumed, unexpired, not cancelled) authorization the registration endpoints refuse, so a
// student can never enrol, add or replace a device on their own.
//
// INVARIANT - one open authorization per student: `active` is true while the authorization is
// open and is removed when it is consumed or cancelled. (An authorization that merely expires
// keeps `active` until the next authorize call clears it - Stage 2 service.)
import { Schema, model, models, type Model, type Document, type Types } from "mongoose";

export type RegistrationPurpose = "initial" | "replacement" | "recovery";

export interface IPasskeyRegistrationAuthorization extends Document {
  student: Types.ObjectId;
  authorizedBy: Types.ObjectId;
  purpose: RegistrationPurpose;
  /** The Warden confirmed the student's identity against their college ID. Must be true. */
  idVerified: boolean;
  note?: string;
  expiresAt: Date;
  active?: true;
  consumedAt?: Date;
  consumedCredential?: Types.ObjectId;
  cancelledAt?: Date;
  cancelledBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const registrationAuthorizationSchema = new Schema<IPasskeyRegistrationAuthorization>(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    authorizedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    purpose: { type: String, enum: ["initial", "replacement", "recovery"], required: true },
    idVerified: {
      type: Boolean,
      required: true,
      validate: { validator: (value: boolean) => value === true, message: "College ID verification is required." },
    },
    note: { type: String, trim: true, maxlength: 300 },
    expiresAt: { type: Date, required: true },
    active: { type: Boolean },
    consumedAt: { type: Date },
    consumedCredential: { type: Schema.Types.ObjectId, ref: "PasskeyCredential" },
    cancelledAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

registrationAuthorizationSchema.index(
  { student: 1 },
  { unique: true, partialFilterExpression: { active: true }, name: "one_open_authorization_per_student" }
);

// History per student (different key pattern from the partial unique index above on purpose).
registrationAuthorizationSchema.index({ student: 1, createdAt: -1 });

export const PasskeyRegistrationAuthorization: Model<IPasskeyRegistrationAuthorization> =
  (models.PasskeyRegistrationAuthorization as Model<IPasskeyRegistrationAuthorization>) ||
  model<IPasskeyRegistrationAuthorization>("PasskeyRegistrationAuthorization", registrationAuthorizationSchema);

export default PasskeyRegistrationAuthorization;
