// models/PasskeyCredential.ts
//
// A WebAuthn credential (passkey) registered for a student. Only PUBLIC data is stored: the
// credential ID, the public key, the signature counter and authenticator metadata. No private
// key, no biometric data and no biometric template ever reaches the server.
//
// INVARIANT - one active credential per student:
//   `active` is true exactly while status is "pending_approval" or "approved", and is absent
//   otherwise. The partial unique index on { student } where { active: true } makes it
//   impossible for a student to hold two live credentials, whatever the application code does.
//   A replacement therefore requires the old credential to be revoked first (see
//   lib/passkey/credential-status.ts → statusPatch()).
import { Schema, model, models, type Model, type Document, type Types } from "mongoose";
import { isActiveStatus, CREDENTIAL_STATUSES, type CredentialStatus } from "@/lib/passkey/credential-status";

export interface IPasskeyCredential extends Document {
  student: Types.ObjectId;
  /** base64url credential ID (globally unique) */
  credentialId: string;
  /** base64url COSE public key. `select: false` - never returned unless explicitly requested. */
  publicKey: string;
  counter: number;
  transports: string[];
  deviceType: "singleDevice" | "multiDevice";
  /** BE flag: the credential can be synced/backed up. */
  backupEligible: boolean;
  /** BS flag: the credential is currently backed up. Refreshed on every authentication. */
  backedUp: boolean;
  aaguid?: string;
  attestationFormat?: string;

  status: CredentialStatus;
  active?: true;

  /** Warden-visible device hint (derived from the User-Agent at registration). */
  label?: string;
  userAgent?: string;
  /** The supervised Warden authorization this registration consumed. */
  authorization?: Types.ObjectId;

  registeredAt: Date;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  rejectedBy?: Types.ObjectId;
  rejectedAt?: Date;
  rejectedReason?: string;
  revokedBy?: Types.ObjectId;
  revokedAt?: Date;
  revokedReason?: string;
  lastUsedAt?: Date;

  /** Review flags raised by the backup policy (e.g. BACKUP_ELIGIBLE). */
  flags: string[];
  createdAt: Date;
  updatedAt: Date;
}

const passkeyCredentialSchema = new Schema<IPasskeyCredential>(
  {
    student: { type: Schema.Types.ObjectId, ref: "User", required: true },
    credentialId: { type: String, required: true, unique: true },
    publicKey: { type: String, required: true, select: false },
    counter: { type: Number, required: true, default: 0, min: 0 },
    transports: { type: [String], default: [] },
    deviceType: { type: String, enum: ["singleDevice", "multiDevice"], required: true },
    backupEligible: { type: Boolean, required: true, default: false },
    backedUp: { type: Boolean, required: true, default: false },
    aaguid: { type: String },
    attestationFormat: { type: String },

    status: { type: String, enum: CREDENTIAL_STATUSES, required: true, default: "pending_approval" },
    active: { type: Boolean },

    label: { type: String, trim: true, maxlength: 120 },
    userAgent: { type: String, trim: true, maxlength: 400 },
    authorization: { type: Schema.Types.ObjectId, ref: "PasskeyRegistrationAuthorization" },

    registeredAt: { type: Date, required: true, default: Date.now },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
    rejectedBy: { type: Schema.Types.ObjectId, ref: "User" },
    rejectedAt: { type: Date },
    rejectedReason: { type: String, trim: true, maxlength: 300 },
    revokedBy: { type: Schema.Types.ObjectId, ref: "User" },
    revokedAt: { type: Date },
    revokedReason: { type: String, trim: true, maxlength: 300 },
    lastUsedAt: { type: Date },

    flags: { type: [String], default: [] },
  },
  { timestamps: true }
);

// Keep `active` in step with `status` for document create/save paths. (updateOne() and friends
// skip hooks - they must use statusPatch().)
passkeyCredentialSchema.pre("validate", function (next) {
  this.active = isActiveStatus(this.status) ? true : undefined;
  next();
});

// One live (pending or approved) credential per student - enforced by the database.
passkeyCredentialSchema.index(
  { student: 1 },
  { unique: true, partialFilterExpression: { active: true }, name: "one_active_passkey_per_student" }
);
// History / listing per student. (Deliberately a different key pattern from the partial unique
// index above: older MongoDB versions refuse two indexes on the same key pattern.)
passkeyCredentialSchema.index({ student: 1, registeredAt: -1 });
passkeyCredentialSchema.index({ status: 1, registeredAt: -1 });

export const PasskeyCredential: Model<IPasskeyCredential> =
  (models.PasskeyCredential as Model<IPasskeyCredential>) ||
  model<IPasskeyCredential>("PasskeyCredential", passkeyCredentialSchema);

export default PasskeyCredential;
