// models/QrScanEvent.ts
//
// Short-lived "QR scan outcome" events for the ESP32 attendance terminal.
// Deliberately contains NO personal data (no student id / name / register number / room):
// the terminal may only learn WHAT happened to a scanned QR, never WHO scanned it.
// Documents expire automatically (TTL) — the terminal only ever needs the last few seconds.
import { Schema, model, models, type Document, type Model } from "mongoose";

export type QrScanEventType = "verified" | "invalid" | "expired";

export interface IQrScanEvent extends Document {
  type: QrScanEventType;
  createdAt: Date;
}

export const QR_SCAN_EVENT_TTL_SECONDS = 120;

const qrScanEventSchema = new Schema<IQrScanEvent>({
  type: { type: String, enum: ["verified", "invalid", "expired"], required: true },
  createdAt: { type: Date, default: Date.now, expires: QR_SCAN_EVENT_TTL_SECONDS },
});

export const QrScanEvent: Model<IQrScanEvent> =
  (models.QrScanEvent as Model<IQrScanEvent>) ||
  model<IQrScanEvent>("QrScanEvent", qrScanEventSchema);

export default QrScanEvent;
