// components/dashboard/content/student/StudentAttendance.tsx
//
// Full student attendance flow with real browser GPS, QR scanning & server-authoritative geofencing.
//
// ─── FLOW ────────────────────────────────────────────────────────────
//   1. GET /api/attendance/status → is a Warden session active? (+ geofence config)
//   2. Location check via navigator.geolocation.watchPosition (25s acquisition window)
//      Collects multiple readings, picks the best by lowest accuracy value.
//      Accepts early once accuracy ≤ 80m and ≥ 2 readings collected.
//   3. The reading is evaluated IMMEDIATELY with evaluateGeofence() (shared with the
//      backend): inside → "Location Verified"; outside → "Outside Hostel Geofence";
//      poor accuracy → "Low GPS Accuracy". Failed checks never reach the QR scanner.
//   4. Student scans the Warden QR (rear camera, high-resolution constraints)
//   5. POST /api/attendance/mark with { latitude, longitude, accuracy, qrToken }
//   6. Backend independently re-validates session, QR, duplicate, accuracy & geofence
//   7. Success / Already Marked / Out of Bounds / Poor Accuracy / No Session / Expired
// ─────────────────────────────────────────────────────────────────────

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  ShieldCheck,
  XCircle,
  Loader2,
  CalendarDays,
  Clock,
  Hash,
  DoorOpen,
  Wifi,
  CircleDot,
  AlertTriangle,
  Fingerprint,
  User,
  RotateCcw,
  Navigation,
  QrCode,
  CameraOff,
} from "lucide-react";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { evaluateGeofence, type GeofenceConfig } from "@/lib/constants/geofence";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";

type Stage =
  | "checking-session"
  | "checking-location"
  | "location-verified"
  | "scanning-qr"
  | "verifying"
  | "success"
  | "already-marked"
  | "no-session"
  | "session-expired"
  | "out-of-bounds"
  | "poor-accuracy"
  | "invalid-qr"
  | "camera-error"
  | "permission-denied"
  | "position-unavailable"
  | "location-timeout"
  | "error";

/* ── Attendance record from backend ───────────────────────────────── */
interface AttendanceResult {
  studentName?: string;
  registerNumber?: string;
  roomNumber?: string;
  date?: string;
  markedAt?: string;
  status?: string;
  distanceMeters?: number;
}

interface Coords {
  latitude: number;
  longitude: number;
  accuracy: number;
}

interface GeoExtra {
  distanceMeters?: number;
  allowedRadius?: number;
  accuracy?: number;
  maxAccuracy?: number;
  /** Optional overrides for the generic "error" screen (auth expiry, geofence not configured…) */
  title?: string;
  message?: string;
}

const AUTH_EXPIRED_EXTRA: GeoExtra = {
  title: "Login Session Expired",
  message: "Your login session has expired. Please log in again to mark attendance.",
};
const GEOFENCE_NOT_CONFIGURED_EXTRA: GeoExtra = {
  title: "Location Verification Unavailable",
  message: "Hostel location verification has not been configured. Please contact your warden or administrator.",
};

/* ═══════════════════════════════════════════════════════════════════ */
/* STEP 1: CHECKING ACTIVE WARDEN SESSION                              */
function CheckingSessionStage() {
  return (
    <StageCard>
      <div className="flex flex-col items-center gap-6 px-6 py-8 text-center sm:px-10 sm:py-12 lg:flex-row lg:gap-10 lg:px-14 lg:py-16 lg:text-left">
        <Loader2 className="h-14 w-14 animate-spin text-primary" />
        <div className="flex flex-col gap-3">
          <span className="text-[12px] font-bold uppercase tracking-wider text-primary">Mark Attendance</span>
          <h2 className="text-[20px] font-bold text-heading sm:text-[24px]">Checking attendance status…</h2>
          <p className="max-w-lg text-[14px] font-medium leading-relaxed text-heading/55 sm:text-[15px]">
            Checking whether today&apos;s attendance session is open.
          </p>
        </div>
      </div>
    </StageCard>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* STEP 2: CHECKING LOCATION (watchPosition best-reading strategy)    */
/* ═══════════════════════════════════════════════════════════════════ */
// GPS acquisition constants (kept separate from geofence security constants)
const GPS_ACQUISITION_WINDOW_MS = 25000;  // 25 s max window to collect readings
const GPS_MIN_READINGS_BEFORE_ACCEPT = 2; // wait for at least 2 readings before accepting
const GPS_TARGET_ACCURACY_M = 80;         // eagerly accept if we hit this or better
const GPS_WATCH_TIMEOUT_MS = 10000;       // per-position watchPosition timeout

type LocationFailure = "permission-denied" | "position-unavailable" | "location-timeout";

interface LocationProgress {
  text: string;
  readings: number;
  bestAccuracy: number | null;
}

/**
 * Acquires a FRESH GPS fix (maximumAge: 0 → the browser may not return a cached position).
 * Collects readings for up to GPS_ACQUISITION_WINDOW_MS and returns the most accurate one.
 *
 * Used twice: (1) the initial location check and (2) immediately before the attendance is
 * submitted, so the coordinates sent to /api/attendance/mark are always current.
 *
 * Exactly one of onSuccess / onFailure fires (never after cancel). Returns a cancel function.
 */
function startLocationAcquisition(
  handlers: {
    onProgress?: (progress: LocationProgress) => void;
    onSuccess: (coords: Coords) => void;
    onFailure: (reason: LocationFailure) => void;
  },
  // The initial check waits for 2 readings (cold GPS). The pre-submit re-check passes 1: the GPS
  // is already warm, the QR is time-limited, and accuracy + geofence are still fully evaluated.
  minReadings: number = GPS_MIN_READINGS_BEFORE_ACCEPT
): () => void {
  if (typeof window === "undefined" || !navigator.geolocation) {
    handlers.onFailure("position-unavailable");
    return () => undefined;
  }

  let cancelled = false;
  let settled = false;
  let watchId: number | null = null;
  let windowTimer: ReturnType<typeof setTimeout> | null = null;
  let positionUnavailable = false;
  const readings: Array<{ lat: number; lng: number; acc: number }> = [];

  const bestAccuracy = () =>
    readings.length ? Math.round(readings.reduce((m, r) => (r.acc < m ? r.acc : m), Infinity)) : null;

  const report = (text: string) => {
    if (!cancelled) handlers.onProgress?.({ text, readings: readings.length, bestAccuracy: bestAccuracy() });
  };

  const stopWatching = () => {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    if (windowTimer !== null) {
      clearTimeout(windowTimer);
      windowTimer = null;
    }
  };

  const succeed = () => {
    if (cancelled || settled || readings.length === 0) return;
    settled = true;
    stopWatching();
    const best = [...readings].sort((x, y) => x.acc - y.acc)[0]!;
    handlers.onSuccess({ latitude: best.lat, longitude: best.lng, accuracy: best.acc });
  };

  const fail = (reason: LocationFailure) => {
    if (cancelled || settled) return;
    settled = true;
    stopWatching();
    handlers.onFailure(reason);
  };

  report("Requesting location access…");

  // When the window ends, use the best reading we have (even if below target accuracy) —
  // the accuracy/geofence evaluation decides whether it is good enough.
  windowTimer = setTimeout(() => {
    if (readings.length > 0) succeed();
    else fail(positionUnavailable ? "position-unavailable" : "location-timeout");
  }, GPS_ACQUISITION_WINDOW_MS);

  watchId = navigator.geolocation.watchPosition(
    (position) => {
      if (cancelled || settled) return;
      const acc = position.coords.accuracy;
      // Poor readings are kept (not silently dropped) so the student sees "Low GPS Accuracy"
      // with the real number instead of a misleading timeout.
      readings.push({ lat: position.coords.latitude, lng: position.coords.longitude, acc });
      report(`Getting precise location… (${Math.round(acc)}m accuracy)`);
      if (acc <= GPS_TARGET_ACCURACY_M && readings.length >= minReadings) {
        succeed();
      }
    },
    (error) => {
      if (cancelled || settled) return;
      if (error.code === error.PERMISSION_DENIED) {
        fail("permission-denied");
      } else if (error.code === error.POSITION_UNAVAILABLE) {
        // Can be transient — the acquisition window decides final failure.
        positionUnavailable = true;
        report("GPS signal weak — keep trying…");
      } else if (error.code === error.TIMEOUT) {
        // watchPosition timeout is per-call; keep watching until the window ends.
        report("GPS still acquiring — please wait…");
      }
    },
    { enableHighAccuracy: true, timeout: GPS_WATCH_TIMEOUT_MS, maximumAge: 0 }
  );

  return () => {
    cancelled = true;
    stopWatching();
  };
}

type GeofenceOutcome =
  | { ok: true; distanceMeters: number }
  | { ok: false; stage: Stage; extra?: GeoExtra };

/** Maps a location fix to the student-facing result using the shared evaluateGeofence(). */
function checkCoordsAgainstGeofence(coords: Coords, cfg: GeofenceConfig | null): GeofenceOutcome {
  if (!cfg) return { ok: false, stage: "error" };
  const result = evaluateGeofence(coords.latitude, coords.longitude, coords.accuracy, cfg);
  switch (result.status) {
    case "inside":
      return { ok: true, distanceMeters: result.displayDistanceMeters };
    case "outside":
      return {
        ok: false,
        stage: "out-of-bounds",
        extra: { distanceMeters: result.displayDistanceMeters, allowedRadius: cfg.radiusMeters },
      };
    case "poor-accuracy":
      return {
        ok: false,
        stage: "poor-accuracy",
        extra: { accuracy: Math.round(coords.accuracy), maxAccuracy: cfg.maxAccuracyMeters },
      };
    default: // invalid-config
      return { ok: false, stage: "error", extra: GEOFENCE_NOT_CONFIGURED_EXTRA };
  }
}

function CheckingLocationStage({
  geofence,
  onVerified,
  onError,
}: {
  geofence: GeofenceConfig | null;
  onVerified: (coords: Coords, distanceMeters: number) => void;
  onError: (stage: Stage, extra?: GeoExtra) => void;
}) {
  const [statusText, setStatusText] = useState("Requesting location access…");
  const [readingCount, setReadingCount] = useState(0);
  const [bestAccuracy, setBestAccuracy] = useState<number | null>(null);

  // The GPS effect runs once per mount, so it reads the latest callbacks / geofence config
  // through refs instead of capturing first-render closures.
  const onVerifiedRef = useRef(onVerified);
  const onErrorRef = useRef(onError);
  const geofenceRef = useRef(geofence);
  useEffect(() => {
    onVerifiedRef.current = onVerified;
    onErrorRef.current = onError;
    geofenceRef.current = geofence;
  }, [onVerified, onError, geofence]);

  useEffect(() => {
    return startLocationAcquisition({
      onProgress: (p) => {
        setStatusText(p.text);
        setReadingCount(p.readings);
        setBestAccuracy(p.bestAccuracy);
      },
      onSuccess: (coords) => {
        // Evaluated immediately: outside / poor accuracy never reach "Location Verified".
        const outcome = checkCoordsAgainstGeofence(coords, geofenceRef.current);
        if (outcome.ok) onVerifiedRef.current(coords, outcome.distanceMeters);
        else onErrorRef.current(outcome.stage, outcome.extra);
      },
      onFailure: (reason) => onErrorRef.current(reason),
    });
  }, []);

  return (
    <StageCard>
      <div className="flex flex-col items-center gap-6 px-6 py-8 text-center sm:px-10 sm:py-12 lg:px-14 lg:py-16 lg:flex-row lg:gap-10 lg:text-left">
        {/* Large Location Icon with pulse */}
        <div className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-primary/10 lg:h-28 lg:w-28">
          <MapPin className="h-12 w-12 text-primary animate-bounce lg:h-14 lg:w-14" />
          <span className="absolute inset-0 rounded-3xl border-2 border-primary/30 animate-ping opacity-30" />
        </div>

        {/* Content */}
        <div className="flex flex-col gap-3">
          <span className="text-[12px] font-bold uppercase tracking-wider text-primary">
            Mark Attendance
          </span>
          <h2 className="text-[20px] font-bold text-heading sm:text-[24px]">
            Checking your location…
          </h2>
          <p className="max-w-lg text-[14px] font-medium leading-relaxed text-heading/55 sm:text-[15px]">
            Please allow location access to verify that you are inside the hostel premises.
          </p>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 text-[12px] font-semibold text-heading/40">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              {statusText}
            </div>
            {readingCount > 0 && bestAccuracy !== null && (
              <div className="flex items-center gap-2 text-[11px] font-medium text-heading/30">
                <CircleDot className="h-3.5 w-3.5 text-primary/40" />
                {readingCount} {readingCount === 1 ? "reading" : "readings"} · Best accuracy: {bestAccuracy}m
              </div>
            )}
          </div>
        </div>
      </div>
    </StageCard>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* STEP 3: LOCATION VERIFIED                                         */
/* ═══════════════════════════════════════════════════════════════════ */
function LocationVerifiedStage({
  distanceMeters,
  allowedRadius,
  onContinue,
}: {
  distanceMeters: number;
  allowedRadius: number;
  onContinue: () => void;
}) {
  return (
    <StageCard>
      <div className="flex flex-col items-center gap-6 px-6 py-8 text-center sm:px-10 sm:py-12 lg:flex-row lg:gap-10 lg:px-14 lg:py-16 lg:text-left">
        <div className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-emerald-500/10 lg:h-28 lg:w-28 animate-fade-up">
          <ShieldCheck className="h-12 w-12 text-emerald-500 lg:h-14 lg:w-14" />
          <span className="absolute inset-0 rounded-3xl border-2 border-emerald-500/20 animate-pulse" />
        </div>
        <div className="flex flex-1 flex-col gap-4 animate-fade-up">
          <div>
            <h2 className="text-[20px] font-bold text-heading sm:text-[24px]">Location Verified</h2>
            <p className="mt-1.5 text-[14px] font-medium text-heading/55 sm:text-[15px]">You are inside the hostel attendance zone.</p>
          </div>
          <div className="flex flex-wrap justify-center gap-3 lg:justify-start">
            <span className="inline-flex items-center gap-2 rounded-xl border border-heading/5 bg-heading/[0.02] px-4 py-2.5 text-[13px] font-semibold text-heading/70">
              <Wifi className="h-4 w-4 text-emerald-500" />
              Distance from Hostel: {distanceMeters} m
            </span>
            <span className="inline-flex items-center gap-2 rounded-xl border border-heading/5 bg-heading/[0.02] px-4 py-2.5 text-[13px] font-semibold text-heading/70">
              <CircleDot className="h-4 w-4 text-primary" />
              Allowed Radius: {allowedRadius} m
            </span>
          </div>
          <button type="button" onClick={onContinue} className="mt-2 inline-flex w-fit items-center gap-2 self-center rounded-2xl bg-primary px-8 py-3.5 text-[14px] font-semibold text-white shadow-glass transition-all duration-200 hover:bg-primary-dark hover:shadow-glass-lg active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer lg:self-start sm:text-[15px]">
            Continue
            <ArrowLeft className="h-4 w-4 rotate-180" />
          </button>
        </div>
      </div>
    </StageCard>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* STEP 4: SCAN ACTIVE WARDEN QR                                     */
// Camera request for the QR scanner.
// Previously only { facingMode: "environment" } was passed with NO width/height, so the browser
// fell back to its default stream (typically 640×480) which was then CSS-stretched → blurry.
// These are *ideal* (not exact) constraints: the browser grants the closest the device supports
// and never fails just because 1080p is unavailable. The granted size is read back and shown.
const QR_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: { ideal: "environment" }, // rear camera on phones; any camera on desktop
  width: { ideal: 1920 },
  height: { ideal: 1080 },
};

function ScanQrStage({
  onScanned,
  onError,
}: {
  onScanned: (token: string) => void;
  onError: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [resolution, setResolution] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let handled = false;
    let started = false;
    let scanner: Html5Qrcode | null = null;
    let startPromise: Promise<void> = Promise.resolve();

    // Each run gets its own element so a late stop()/clear() of an old scanner can never
    // wipe the DOM of a newer one (React StrictMode mounts effects twice in development).
    const target = document.createElement("div");
    target.id = `attendance-qr-reader-${Math.random().toString(36).slice(2)}`;
    host.appendChild(target);

    // Defer start by one tick: in StrictMode the throw-away first mount is cleaned up
    // synchronously, so it never opens a (second) camera stream.
    const timer = setTimeout(() => {
      const instance = new Html5Qrcode(target.id, {
        verbose: false,
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      });
      scanner = instance;

      startPromise = instance
        .start(
          // Positional arg is required by the API; it is ignored when videoConstraints is given.
          { facingMode: "environment" },
          {
            fps: 10,
            // Scan box scales with the preview instead of a fixed 220px. ~85% of the short edge
            // keeps a similar framing tolerance to the original (220px in a ~240px-high view);
            // only this central region is decoded, so a smaller box would be less forgiving.
            qrbox: (viewfinderWidth, viewfinderHeight) => {
              const edge = Math.floor(Math.min(viewfinderWidth, viewfinderHeight) * 0.85);
              return { width: edge, height: edge };
            },
            videoConstraints: QR_VIDEO_CONSTRAINTS,
          },
          (decodedText) => {
            if (disposed || handled) return;
            handled = true;
            onScanned(decodedText);
          },
          () => undefined
        )
        .then(async () => {
          started = true;
          if (disposed) return;
          try {
            const settings = instance.getRunningTrackSettings();
            if (settings.width && settings.height) {
              const label = `${settings.width}×${settings.height}`;
              console.info(`[attendance-qr] camera stream granted: ${label}`);
              setResolution(label);
            }
            // Ask for continuous autofocus where the camera exposes it (best effort).
            const caps = instance.getRunningTrackCapabilities() as MediaTrackCapabilities & {
              focusMode?: string[];
            };
            if (caps.focusMode?.includes("continuous")) {
              await instance.applyVideoConstraints({
                advanced: [{ focusMode: "continuous" } as unknown as MediaTrackConstraintSet],
              });
            }
          } catch {
            // diagnostics / autofocus are optional — never fail the scan because of them
          }
        })
        .catch(() => {
          if (!disposed) onError();
        });
    }, 0);

    return () => {
      disposed = true;
      clearTimeout(timer);
      const instance = scanner;
      // startPromise never rejects. Waiting for it guarantees stop() is not called before
      // start() has finished, which previously left the camera running after the scanner closed.
      void startPromise.then(async () => {
        if (instance && started) {
          try {
            await instance.stop(); // stops every track → releases the camera
          } catch {
            // already stopped
          }
          try {
            instance.clear();
          } catch {
            // nothing to clear
          }
        }
        target.remove();
      });
    };
  }, [onError, onScanned]);

  return (
    <StageCard>
      <div className="flex flex-col items-center gap-6 px-6 py-8 text-center sm:px-10 sm:py-12 lg:flex-row lg:gap-10 lg:px-14 lg:py-16 lg:text-left">
        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-primary/10 lg:h-28 lg:w-28">
          <QrCode className="h-12 w-12 text-primary lg:h-14 lg:w-14" />
        </div>
        <div className="flex flex-1 flex-col gap-4">
          <div>
            <h2 className="text-[20px] font-bold text-heading sm:text-[24px]">Scan Warden QR</h2>
            <p className="mt-1.5 text-[14px] font-medium text-heading/55 sm:text-[15px]">Scan the active attendance QR displayed by your warden.</p>
          </div>
          <div className="w-full max-w-[420px]">
            <div ref={hostRef} className="w-full overflow-hidden rounded-2xl bg-white/40" />
            {resolution && (
              <p className="mt-2 text-[11px] font-medium text-heading/35">Camera: {resolution}</p>
            )}
          </div>
        </div>
      </div>
    </StageCard>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* STEP 5: VERIFYING ATTENDANCE (backend call with GPS and QR payload) */
/* ═══════════════════════════════════════════════════════════════════ */
function VerifyingStage({
  qrToken,
  geofence,
  onResult,
}: {
  qrToken: string;
  geofence: GeofenceConfig | null;
  onResult: (stage: Stage, data?: AttendanceResult, extra?: GeoExtra) => void;
}) {
  // Real progress, driven by what is actually happening (no timers):
  //   "locating"   → re-acquiring a fresh GPS fix (the one from the first check may be stale)
  //   "submitting" → POST /api/attendance/mark with the FRESH coordinates + scanned QR token
  const [phase, setPhase] = useState<"locating" | "submitting">("locating");
  const [locationText, setLocationText] = useState("Re-checking your current location…");

  const geofenceRef = useRef(geofence);
  const onResultRef = useRef(onResult);
  useEffect(() => {
    geofenceRef.current = geofence;
    onResultRef.current = onResult;
  }, [geofence, onResult]);

  useEffect(() => {
    let cancelled = false;
    let controller: AbortController | null = null;

    async function submit(coords: Coords) {
      controller = new AbortController();
      try {
        const res = await fetch("/api/attendance/mark", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            latitude: coords.latitude,
            longitude: coords.longitude,
            accuracy: coords.accuracy,
            qrToken,
          }),
        });
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        const report = onResultRef.current;

        if (res.status === 201) {
          report("success", data?.record);
        } else if (res.status === 401 || data?.code === "AUTH_EXPIRED" || data?.code === "UNAUTHORIZED") {
          report("error", undefined, AUTH_EXPIRED_EXTRA);
        } else if (data?.code === "ALREADY_MARKED") {
          report("already-marked", data.record);
        } else if (data?.code === "OUT_OF_BOUNDS") {
          report("out-of-bounds", undefined, {
            distanceMeters: data.distanceMeters,
            allowedRadius: data.allowedRadius,
          });
        } else if (data?.code === "POOR_GPS_ACCURACY") {
          report("poor-accuracy", undefined, {
            accuracy: data.accuracy,
            maxAccuracy: data.maxAllowedAccuracy,
          });
        } else if (data?.code === "LOCATION_REQUIRED") {
          report("permission-denied");
        } else if (data?.code === "INVALID_QR") {
          report("invalid-qr");
        } else if (data?.code === "SESSION_EXPIRED") {
          report("session-expired");
        } else if (data?.code === "GEOFENCE_NOT_CONFIGURED") {
          report("error", undefined, GEOFENCE_NOT_CONFIGURED_EXTRA);
        } else {
          report("error");
        }
      } catch {
        if (!cancelled) onResultRef.current("error");
      }
    }

    // Step 1: always take a NEW location fix right before submitting. The reading from the
    // initial check is never reused — the student may have walked away since then.
    const cancelAcquisition = startLocationAcquisition({
      onProgress: (p) => setLocationText(p.text),
      onFailure: (reason) => onResultRef.current(reason),
      onSuccess: (coords) => {
        if (cancelled) return;
        // Instant feedback on the fresh fix. The backend re-evaluates the same coordinates and
        // remains the final authority.
        const outcome = checkCoordsAgainstGeofence(coords, geofenceRef.current);
        if (!outcome.ok) {
          onResultRef.current(outcome.stage, undefined, outcome.extra);
          return;
        }
        setPhase("submitting");
        void submit(coords);
      },
    }, 1);

    return () => {
      cancelled = true;
      cancelAcquisition();
      controller?.abort();
    };
  }, [qrToken]);

  const steps = [
    { label: locationText, done: phase === "submitting", active: phase === "locating" },
    { label: "Validating QR code & hostel geofence", done: false, active: phase === "submitting" },
    { label: "Recording attendance", done: false, active: false },
  ];

  return (
    <StageCard>
      <div className="flex flex-col items-center gap-6 px-6 py-8 text-center sm:px-10 sm:py-12 lg:px-14 lg:py-16 lg:flex-row lg:gap-10 lg:text-left">
        {/* Icon */}
        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-3xl bg-primary/10 lg:h-28 lg:w-28">
          <Fingerprint className="h-12 w-12 animate-pulse text-primary lg:h-14 lg:w-14" />
        </div>

        {/* Content */}
        <div className="flex flex-1 flex-col gap-5">
          <div>
            <h2 className="text-[20px] font-bold text-heading sm:text-[24px]">
              Verify Attendance
            </h2>
            <p className="mt-1.5 text-[14px] font-medium text-heading/55 sm:text-[15px]">
              Re-checking your location and submitting your attendance. Please stay where you are…
            </p>
          </div>

          {/* Verification steps */}
          <div className="flex flex-col gap-3">
            {steps.map((step, i) => (
              <div
                key={i}
                className="flex items-center gap-3 text-[13px] font-semibold sm:text-[14px]"
              >
                {step.done ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />
                ) : step.active ? (
                  <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary/60" />
                ) : (
                  <CircleDot className="h-5 w-5 shrink-0 text-heading/20" />
                )}
                <span className={step.done || step.active ? "text-heading/70" : "text-heading/35"}>
                  {step.label}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </StageCard>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* STEP 4: SUCCESS STATE                                            */
/* ═══════════════════════════════════════════════════════════════════ */
function SuccessStage({
  studentName,
  record,
}: {
  studentName: string;
  record: AttendanceResult;
}) {
  const router = useRouter();
  const now = new Date(record.markedAt || Date.now());

  const dateStr = now.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const timeStr = now.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  const istHour = parseInt(
    now.toLocaleTimeString("en-US", {
      timeZone: "Asia/Kolkata",
      hour12: false,
      hour: "numeric",
    }),
    10
  );
  const greeting =
    istHour < 12 ? "Good morning" : istHour < 17 ? "Good afternoon" : "Good evening";

  const details = [
    { icon: Hash, label: "Register Number", value: record.registerNumber || "—" },
    { icon: User, label: "Student Name", value: studentName || record.studentName || "—" },
    { icon: DoorOpen, label: "Room Number", value: record.roomNumber || "—" },
    { icon: CalendarDays, label: "Date", value: dateStr },
    { icon: Clock, label: "Time", value: timeStr },
    { icon: CheckCircle2, label: "Status", value: "Present", accent: true },
  ];

  return (
    <StageCard className="animate-fade-up">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-0">
        {/* Left: Success message */}
        <div className="flex flex-col items-center gap-5 px-6 py-8 text-center sm:px-10 lg:items-start lg:justify-center lg:py-12 lg:text-left">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/10 lg:h-24 lg:w-24">
            <CheckCircle2 className="h-10 w-10 text-emerald-500 lg:h-12 lg:w-12" />
          </div>

          <div>
            <h2 className="text-[22px] font-bold text-heading sm:text-[26px]">
              Attendance Marked!
            </h2>
            <p className="mt-2 text-[15px] font-medium text-heading/60 sm:text-[16px]">
              {greeting}, {studentName}
            </p>
            <p className="mt-1 text-[13px] font-medium text-heading/45 sm:text-[14px]">
              Your attendance has been recorded successfully.
            </p>
          </div>

          <button
            type="button"
            onClick={() => router.push("/dashboard/student")}
            className="mt-2 inline-flex items-center gap-2 rounded-2xl bg-primary px-7 py-3.5 text-[14px] font-semibold text-white shadow-glass transition-all duration-200 hover:bg-primary-dark hover:shadow-glass-lg active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:text-[15px] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </button>
        </div>

        {/* Right: Details */}
        <div className="flex flex-col justify-center border-t border-heading/5 px-6 py-6 sm:px-10 lg:border-l lg:border-t-0 lg:py-10">
          <div className="space-y-0">
            {details.map((d) => (
              <div
                key={d.label}
                className="flex items-center gap-3 border-b border-heading/5 py-3.5 last:border-0"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/8 text-primary/70">
                  <d.icon className="h-4.5 w-4.5" />
                </span>
                <span className="min-w-0 flex-1 text-[12px] font-semibold uppercase tracking-wide text-heading/40">
                  {d.label}
                </span>
                <span
                  className={`text-right text-[14px] font-semibold ${
                    d.accent ? "text-emerald-600" : "text-heading"
                  }`}
                >
                  {d.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </StageCard>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* ALREADY MARKED STATE                                             */
/* ═══════════════════════════════════════════════════════════════════ */
function AlreadyMarkedStage({ record }: { record?: AttendanceResult }) {
  const router = useRouter();
  const markedAt = record?.markedAt ? new Date(record.markedAt) : new Date();

  const dateStr = markedAt.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const timeStr = markedAt.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

  return (
    <StageCard className="animate-fade-up">
      <div className="flex flex-col items-center gap-6 px-6 py-8 text-center sm:px-10 sm:py-12 lg:px-14 lg:py-16 lg:flex-row lg:gap-10 lg:text-left">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-amber-500/10 lg:h-24 lg:w-24">
          <ShieldCheck className="h-10 w-10 text-amber-500 lg:h-12 lg:w-12" />
        </div>

        <div className="flex flex-1 flex-col gap-4">
          <div>
            <h2 className="text-[20px] font-bold text-heading sm:text-[24px]">
              Attendance Already Marked
            </h2>
            <p className="mt-2 text-[14px] font-medium text-heading/55 sm:text-[15px]">
              Your attendance has already been recorded for today.
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-3 lg:justify-start">
            <span className="inline-flex items-center gap-2 rounded-xl border border-heading/5 bg-heading/[0.02] px-4 py-2.5 text-[13px] font-semibold text-heading/70">
              <CalendarDays className="h-4 w-4 text-primary/60" />
              {dateStr}
            </span>
            <span className="inline-flex items-center gap-2 rounded-xl border border-heading/5 bg-heading/[0.02] px-4 py-2.5 text-[13px] font-semibold text-heading/70">
              <Clock className="h-4 w-4 text-primary/60" />
              {timeStr}
            </span>
            <span className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/10 bg-emerald-500/5 px-4 py-2.5 text-[13px] font-bold text-emerald-600">
              <CheckCircle2 className="h-4 w-4" />
              Present
            </span>
          </div>

          <button
            type="button"
            onClick={() => router.push("/dashboard/student")}
            className="mt-2 inline-flex w-fit items-center gap-2 self-center rounded-2xl bg-primary px-7 py-3.5 text-[14px] font-semibold text-white shadow-glass transition-all duration-200 hover:bg-primary-dark hover:shadow-glass-lg active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 lg:self-start sm:text-[15px] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </button>
        </div>
      </div>
    </StageCard>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* UNAVAILABLE / ERROR / GEOFENCE STATES                             */
/* ═══════════════════════════════════════════════════════════════════ */
function UnavailableStage({
  type,
  extra,
  allowedRadius,
  maxAccuracy,
  onRetry,
}: {
  type:
    | "no-session"
    | "session-expired"
    | "out-of-bounds"
    | "poor-accuracy"
    | "invalid-qr"
    | "camera-error"
    | "permission-denied"
    | "position-unavailable"
    | "location-timeout"
    | "error";
  extra?: GeoExtra;
  allowedRadius?: number;
  maxAccuracy?: number;
  onRetry: () => void;
}) {
  const router = useRouter();

  const config: Record<
    typeof type,
    {
      icon: typeof XCircle;
      iconColor: string;
      iconBg: string;
      title: string;
      desc: string;
    }
  > = {
    "no-session": {
      icon: XCircle,
      iconColor: "text-red-400",
      iconBg: "bg-red-500/10",
      title: "Attendance Unavailable",
      desc: "No active attendance session is currently available. Please check back when the warden starts attendance.",
    },
    "session-expired": {
      icon: AlertTriangle,
      iconColor: "text-amber-500",
      iconBg: "bg-amber-500/10",
      title: "Attendance QR Expired",
      desc: "This attendance session has ended or expired. Please ask your warden to start a new attendance session, then try again.",
    },
    "out-of-bounds": {
      icon: Navigation,
      iconColor: "text-red-500",
      iconBg: "bg-red-500/10",
      title: "Outside Hostel Geofence",
      desc: "You must be inside the hostel premises to mark attendance.",
    },
    "poor-accuracy": {
      icon: Wifi,
      iconColor: "text-amber-500",
      iconBg: "bg-amber-500/10",
      title: "Low GPS Accuracy",
      desc: "Your GPS accuracy is insufficient. Please move to an open area or enable high accuracy GPS and try again.",
    },
    "invalid-qr": {
      icon: QrCode,
      iconColor: "text-red-500",
      iconBg: "bg-red-500/10",
      title: "Invalid Attendance QR",
      desc: "QR is no longer valid. Please scan the current attendance QR.",
    },
    "camera-error": {
      icon: CameraOff,
      iconColor: "text-red-500",
      iconBg: "bg-red-500/10",
      title: "Camera Unavailable",
      desc: "Camera access is required to scan the attendance QR. Please allow camera permission in your browser settings (and close other apps using the camera), then try again.",
    },
    "permission-denied": {
      icon: MapPin,
      iconColor: "text-red-500",
      iconBg: "bg-red-500/10",
      title: "Location Permission Denied",
      desc: "Location access is required to verify that you are in the hostel. Please enable location permissions in your browser settings.",
    },
    "position-unavailable": {
      icon: MapPin,
      iconColor: "text-amber-500",
      iconBg: "bg-amber-500/10",
      title: "Location Unavailable",
      desc: "Unable to retrieve your GPS location. Please ensure your device location/GPS is switched on.",
    },
    "location-timeout": {
      icon: Clock,
      iconColor: "text-amber-500",
      iconBg: "bg-amber-500/10",
      title: "Location Check Timed Out",
      desc: "Obtaining GPS coordinates took too long. Please check your signal and try again.",
    },
    error: {
      icon: XCircle,
      iconColor: "text-red-400",
      iconBg: "bg-red-500/10",
      title: "Something Went Wrong",
      desc: "We couldn't process your attendance. Please check your connection and try again.",
    },
  };

  const c = config[type] || config.error;
  const Icon = c.icon;
  const title = extra?.title ?? c.title;
  const desc = extra?.message ?? c.desc;

  return (
    <StageCard className="animate-fade-up">
      <div className="flex flex-col items-center gap-6 px-6 py-8 text-center sm:px-10 sm:py-12 lg:px-14 lg:py-16 lg:flex-row lg:gap-10 lg:text-left">
        <div className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-full ${c.iconBg} lg:h-24 lg:w-24`}>
          <Icon className={`h-10 w-10 ${c.iconColor} lg:h-12 lg:w-12`} />
        </div>

        <div className="flex flex-1 flex-col gap-4">
          <div>
            <h2 className="text-[20px] font-bold text-heading sm:text-[24px]">
              {title}
            </h2>
            <p className="mt-2 max-w-lg text-[14px] font-medium leading-relaxed text-heading/55 sm:text-[15px]">
              {desc}
            </p>
            {type === "poor-accuracy" && (extra?.accuracy ?? 0) >= 1000 && (
              <p className="mt-2 max-w-lg text-[14px] font-medium leading-relaxed text-heading/55 sm:text-[15px]">
                Your device could not determine a precise location. For accurate attendance verification, please use a mobile device with location services enabled.
              </p>
            )}
          </div>

          {/* Out of bounds details */}
          {type === "out-of-bounds" && extra?.distanceMeters !== undefined && (
            <div className="flex flex-wrap justify-center gap-3 lg:justify-start">
              <span className="inline-flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/5 px-4 py-2 text-[13px] font-semibold text-red-600">
                <Navigation className="h-4 w-4 text-red-500" />
                Your Distance: {extra.distanceMeters} m
              </span>
              <span className="inline-flex items-center gap-2 rounded-xl border border-heading/10 bg-heading/[0.02] px-4 py-2 text-[13px] font-semibold text-heading/70">
                <CircleDot className="h-4 w-4 text-primary" />
                Allowed Radius: {extra.allowedRadius ?? allowedRadius ?? 0} m
              </span>
            </div>
          )}

          {/* Poor accuracy details */}
          {type === "poor-accuracy" && extra?.accuracy !== undefined && (
            <div className="flex flex-wrap justify-center gap-3 lg:justify-start">
              <span className="inline-flex items-center gap-2 rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-2 text-[13px] font-semibold text-amber-700">
                <Wifi className="h-4 w-4 text-amber-500" />
                Current Accuracy: ±{extra.accuracy} m
              </span>
              <span className="inline-flex items-center gap-2 rounded-xl border border-heading/10 bg-heading/[0.02] px-4 py-2 text-[13px] font-semibold text-heading/70">
                <CircleDot className="h-4 w-4 text-primary" />
                Required Accuracy: ≤ {extra.maxAccuracy ?? maxAccuracy ?? 200} m
              </span>
            </div>
          )}

          <div className="flex flex-wrap justify-center gap-3 lg:justify-start">
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 rounded-2xl bg-primary px-7 py-3.5 text-[14px] font-semibold text-white shadow-glass transition-all duration-200 hover:bg-primary-dark hover:shadow-glass-lg active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:text-[15px] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              Try Again
            </button>
            <button
              type="button"
              onClick={() => router.push("/dashboard/student")}
              className="inline-flex items-center gap-2 rounded-2xl border border-heading/10 bg-white/50 px-7 py-3.5 text-[14px] font-semibold text-heading/70 transition-all duration-200 hover:bg-white/80 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:text-[15px] cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </button>
          </div>
        </div>
      </div>
    </StageCard>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* SHARED CARD WRAPPER — desktop-filling glassmorphism               */
/* ═══════════════════════════════════════════════════════════════════ */
function StageCard({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={
        "sa-dashboard-card w-full rounded-[20px] border border-white/10 bg-white/[0.79] backdrop-blur-[30px] " +
        className
      }
    >
      {children}
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* MAIN ORCHESTRATOR                                                */
/* ═══════════════════════════════════════════════════════════════════ */
export function StudentAttendance() {
  const router = useRouter();
  const { user, loading } = useCurrentUser();

  const [stage, setStage] = useState<Stage>("checking-session");
  const [coords, setCoords] = useState<Coords | null>(null);
  const [qrToken, setQrToken] = useState("");
  const [distanceMeters, setDistanceMeters] = useState<number>(0);
  const [geoExtra, setGeoExtra] = useState<GeoExtra | undefined>(undefined);
  const [record, setRecord] = useState<AttendanceResult>({});
  const [geofence, setGeofence] = useState<GeofenceConfig | null>(null);

  const studentName = user?.fullName?.trim() || "Student";

  // Re-usable session check (initial load AND "Try Again"). Previously the check lived in a
  // mount-only effect, so "Try Again" set stage to "checking-session" and spun forever.
  const checkSession = useCallback(async (isCancelled: () => boolean = () => false) => {
    try {
      const res = await fetch("/api/attendance/status", {
        credentials: "include",
        cache: "no-store",
      });
      if (isCancelled()) return;
      if (res.status === 401) {
        setGeoExtra(AUTH_EXPIRED_EXTRA);
        setStage("error");
        return;
      }
      if (!res.ok) {
        setStage("error");
        return;
      }
      const data = await res.json();
      if (isCancelled()) return;
      if (data.geofence) {
        setGeofence(data.geofence);
      }
      if (data.studentRecord) {
        setRecord(data.studentRecord);
        setStage("already-marked");
      } else if (!data.session) {
        // The warden has not started attendance today
        setStage("no-session");
      } else if (!data.hasActiveSession || !data.session.active || data.session.expired) {
        // A session exists but is expired/inactive (previously unreachable: it was shown as "no session")
        setStage("session-expired");
      } else {
        setStage("checking-location");
      }
    } catch {
      if (!isCancelled()) setStage("error");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void checkSession(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [checkSession]);

  const handleLocationVerified = useCallback((userCoords: Coords, calculatedDistance: number) => {
    setCoords(userCoords);
    setDistanceMeters(calculatedDistance);
    setStage("location-verified");
  }, []);

  const handleLocationError = useCallback((errorStage: Stage, extra?: GeoExtra) => {
    setGeoExtra(extra);
    setStage(errorStage);
  }, []);

  const handleContinueToVerify = useCallback(() => {
    // Defence in depth: never open the scanner unless the verified reading is still inside.
    // (The location is checked AGAIN with a fresh GPS fix right before submission.)
    if (!coords) {
      setStage("error");
      return;
    }
    const outcome = checkCoordsAgainstGeofence(coords, geofence);
    if (!outcome.ok) {
      setGeoExtra(outcome.extra);
      setStage(outcome.stage);
      return;
    }
    setStage("scanning-qr");
  }, [coords, geofence]);

  const handleQrScanned = useCallback((token: string) => {
    setQrToken(token);
    setStage("verifying");
  }, []);

  // Scanner could not start (permission denied / no camera) — this is NOT an invalid QR.
  const handleQrError = useCallback(() => {
    setStage("camera-error");
  }, []);

  const handleVerifyResult = useCallback(
    (resultStage: Stage, data?: AttendanceResult, extra?: GeoExtra) => {
      if (data) setRecord(data);
      setGeoExtra(extra);
      setStage(resultStage);
    },
    []
  );

  const handleRetry = useCallback(() => {
    setGeoExtra(undefined);
    setCoords(null);
    setQrToken("");
    setDistanceMeters(0);
    setStage("checking-session");
    void checkSession();
  }, [checkSession]);

  return (
    <DashboardReveal ready={stage !== "checking-session"} className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      {/* Back nav */}
      <button
        type="button"
        onClick={() => router.push("/dashboard/student")}
        className="group flex w-fit items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold text-heading/70 transition-all duration-200 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
        Back to Dashboard
      </button>

      {/* Page title */}
      <div className="px-1">
        <h1 className="text-[22px] font-bold text-heading sm:text-[26px]">
          Mark Attendance
        </h1>
        <p className="mt-1 text-[13px] font-medium text-heading/50 sm:text-[14px]">
          Verify your GPS location and mark today&apos;s attendance.
        </p>
      </div>

      {/* Stage content — fills available width */}
      <DashboardSwap id={stage} className="pb-4">
        {stage === "checking-session" && <CheckingSessionStage />}

        {stage === "checking-location" && (
          <CheckingLocationStage
            geofence={geofence}
            onVerified={handleLocationVerified}
            onError={handleLocationError}
          />
        )}

        {stage === "location-verified" && (
          <LocationVerifiedStage
            distanceMeters={distanceMeters}
            allowedRadius={geofence?.radiusMeters ?? 0}
            onContinue={handleContinueToVerify}
          />
        )}

        {stage === "scanning-qr" && (
          <ScanQrStage onScanned={handleQrScanned} onError={handleQrError} />
        )}

        {stage === "verifying" && (
          <VerifyingStage qrToken={qrToken} geofence={geofence} onResult={handleVerifyResult} />
        )}

        {stage === "success" && (
          <SuccessStage
            studentName={loading ? "Student" : studentName}
            record={record}
          />
        )}

        {stage === "already-marked" && <AlreadyMarkedStage record={record} />}

        {(stage === "no-session" ||
          stage === "session-expired" ||
          stage === "out-of-bounds" ||
          stage === "poor-accuracy" ||
          stage === "invalid-qr" ||
          stage === "camera-error" ||
          stage === "permission-denied" ||
          stage === "position-unavailable" ||
          stage === "location-timeout" ||
          stage === "error") && (
          <UnavailableStage
            type={stage}
            extra={geoExtra}
            allowedRadius={geofence?.radiusMeters}
            maxAccuracy={geofence?.maxAccuracyMeters}
            onRetry={handleRetry}
          />
        )}
      </DashboardSwap>

      {/* Student Attendance History */}
      <StudentAttendanceHistory key={stage} />
    </DashboardReveal>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* STUDENT ATTENDANCE HISTORY SECTION                                */
/* ═══════════════════════════════════════════════════════════════════ */
interface HistoryRecord {
  id: string;
  date: string;
  formattedDate: string;
  time: string;
  status: string;
  distanceMeters?: number;
  markingMethod: string;
  roomNumber?: string;
}

function StudentAttendanceHistory() {
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function fetchHistory() {
      try {
        setLoading(true);
        const res = await fetch("/api/attendance/history", { credentials: "include" });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        setHistory(data.history || []);
      } catch {
        // Continue silently
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchHistory();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading || history.length === 0) return null;

  return (
    <div className="mt-2 flex flex-col gap-3">
      <h3 className="px-1 text-[16px] font-bold text-heading sm:text-[18px]">
        Your Attendance History
      </h3>

      <StageCard className="p-4 sm:p-6 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[500px] border-collapse text-left">
            <thead>
              <tr className="border-b border-heading/10 pb-2.5 text-[11px] font-bold uppercase tracking-wider text-heading/40">
                <th className="py-2.5 px-2">Date</th>
                <th className="py-2.5 px-2">Check-in Time</th>
                <th className="py-2.5 px-2">Status</th>
                <th className="py-2.5 px-2">Method</th>
                <th className="py-2.5 px-2 text-right">Distance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-heading/[0.05]">
              {history.map((rec) => (
                <tr key={rec.id} className="transition-colors hover:bg-heading/[0.02]">
                  <td className="py-3 px-2 text-[13px] font-semibold text-heading">
                    {rec.formattedDate || rec.date}
                  </td>
                  <td className="py-3 px-2 text-[13px] font-medium text-heading/70">
                    {rec.time}
                  </td>
                  <td className="py-3 px-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        rec.status.toLowerCase() === "present"
                          ? "bg-emerald-500/10 text-emerald-600"
                          : rec.status.toLowerCase() === "late"
                          ? "bg-amber-500/10 text-amber-600"
                          : "bg-rose-500/10 text-rose-500"
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {rec.status}
                    </span>
                  </td>
                  <td className="py-3 px-2 text-[12px] font-mono text-heading/60">
                    {rec.markingMethod || "QR_GPS"}
                  </td>
                  <td className="py-3 px-2 text-right text-[12px] font-mono text-heading/60">
                    {rec.distanceMeters !== undefined ? `${rec.distanceMeters} m` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </StageCard>
    </div>
  );
}

