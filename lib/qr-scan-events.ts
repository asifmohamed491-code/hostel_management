// lib/qr-scan-events.ts
//
// Records QR scan outcomes for the ESP32 terminal (see models/QrScanEvent.ts).
// Best-effort by design: it NEVER throws and never changes the attendance result — a failure
// here must not affect a student's attendance request.
import { QrScanEvent, type QrScanEventType } from "@/models/QrScanEvent";

// Anyone logged in can submit a wrong/old QR; limit how often that can flash the terminal red.
// "verified" is never throttled (it only happens after a real, complete attendance success).
const THROTTLE_MS: Record<QrScanEventType, number> = {
  verified: 0,
  invalid: 3000,
  expired: 3000,
};

export async function recordQrScanEvent(type: QrScanEventType): Promise<void> {
  try {
    const throttle = THROTTLE_MS[type];
    if (throttle > 0) {
      const recent = await QrScanEvent.exists({
        type,
        createdAt: { $gt: new Date(Date.now() - throttle) },
      });
      if (recent) return;
    }
    await QrScanEvent.create({ type });
  } catch (error) {
    console.warn("Failed to record QR scan event:", error);
  }
}
