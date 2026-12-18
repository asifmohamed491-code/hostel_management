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
  User,
  RotateCcw,
  Navigation,
  QrCode,
  CameraOff,
  Camera,
  LocateFixed,
  Radar,
  ScanLine,
  Fingerprint,
} from "lucide-react";
import { browserSupportsWebAuthn, startAuthentication } from "@simplewebauthn/browser";
import { DashboardReveal, DashboardSwap } from "@/components/dashboard/motion/DashboardMotion";
import {
  AlertVisual,
  AttendanceStepper,
  InfoChip,
  RadarVisual,
  ScannerFrame,
  SessionVisual,
  SignalMeter,
  StageShell,
  SuccessVisual,
  VerifyVisual,
  ZoneVisual,
  type Tone,
} from "./AttendanceFlowUI";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { evaluateGeofence, type GeofenceConfig } from "@/lib/constants/geofence";
import { describeWebAuthnError, fetchPasskeyApi } from "@/lib/passkey/client-types";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";

type Stage =
  | "checking-session"
  | "checking-location"
  | "location-verified"
  | "scanning-qr"
  | "verifying-passkey"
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
  | "passkey-not-ready"
  | "passkey-unavailable"
  | "passkey-failed"
  | "error";

interface AttendancePasskeyState {
  enforcement: "off" | "enrolled" | "all";
  available: boolean;
  enrollment: "none" | "pending_approval" | "approved";
  lastOutcome?: "rejected" | "revoked";
  required: boolean;
}

function requiresPasskeyVerification(pk: AttendancePasskeyState | null): boolean {
  if (!pk) return false;
  return pk.required || pk.enforcement === "all" || (pk.enforcement === "enrolled" && pk.enrollment === "approved");
}

interface PasskeyProof {
  challengeId: string;
  response: unknown;
}

/* ── Attendance record from backend ───────────────────────────────── */
interface AttendanceResult {
  studentName?: string;
  registerNumber?: string;
  roomNumber?: string;
  date?: string;
  markedAt?: string;
  status?: string;
  distanceMeters?: number;
  passkeyVerified?: boolean;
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
      <StageShell
        visual={<SessionVisual />}
        eyebrow="Step 1 · Session"
        title="Checking attendance status…"
        description="Looking for today's attendance session opened by your warden."
      >
        <div className="flex items-center gap-2 text-[13px] font-semibold text-heading/50">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          Connecting to the hostel server
        </div>
      </StageShell>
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
      <StageShell
        visual={<RadarVisual readings={readingCount} />}
        eyebrow="Step 2 · Location"
        title="Checking your location…"
        description="Allow location access so we can confirm you are inside the hostel premises."
      >
        <div aria-live="polite" className="flex items-center gap-2 text-[13px] font-semibold text-heading/60">
          <Radar className="h-4 w-4 animate-spin text-primary [animation-duration:2.4s]" />
          {statusText}
        </div>
        <SignalMeter accuracy={bestAccuracy} readings={readingCount} />
      </StageShell>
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
      <StageShell
        tone="success"
        visual={<ZoneVisual distanceMeters={distanceMeters} radiusMeters={allowedRadius} />}
        eyebrow="Location verified"
        title="You're inside the hostel zone"
        description="Great! Next, scan the attendance QR shown by your warden."
      >
        <div className="flex flex-wrap justify-center gap-2.5 lg:justify-start">
          <InfoChip icon={LocateFixed} tone="success">{distanceMeters} m from hostel</InfoChip>
          <InfoChip icon={CircleDot}>Allowed radius {allowedRadius} m</InfoChip>
        </div>
        <button type="button" onClick={onContinue} className="btn btn-primary btn-lg mt-1 w-full sm:w-auto">
          <ScanLine className="h-4 w-4" />
          Continue to Scan QR
        </button>
      </StageShell>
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
  const [cameraReady, setCameraReady] = useState(false);

  const onScannedRef = useRef(onScanned);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onScannedRef.current = onScanned;
    onErrorRef.current = onError;
  }, [onScanned, onError]);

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
            onScannedRef.current(decodedText);
          },
          () => undefined
        )
        .then(async () => {
          started = true;
          if (disposed) return;
          setCameraReady(true);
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
          if (!disposed) onErrorRef.current();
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
  }, []);

  return (
    <StageCard>
      <StageShell
        wideVisual
        visual={
          <div className="w-full max-w-[460px]">
            <div
              className={`att-camera relative w-full overflow-hidden rounded-[24px] bg-heading/90 shadow-[0_24px_50px_-20px_rgba(46,16,101,0.6)] ring-1 ring-white/40 ${
                cameraReady ? "" : "min-h-[260px] sm:min-h-[300px]"
              }`}
            >
              <div ref={hostRef} className="w-full [&_video]:!w-full" />
              {cameraReady ? (
                <ScannerFrame />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-white/80">
                  <span className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10">
                    <Camera className="h-7 w-7" />
                    <span className="att-ripple absolute inset-0 rounded-2xl border-2 border-white/40" />
                  </span>
                  <span className="text-[13px] font-semibold">Starting camera…</span>
                </div>
              )}
            </div>
            {resolution && (
              <p className="mt-2 text-center text-[11px] font-medium text-heading/35 lg:text-left">Camera: {resolution}</p>
            )}
          </div>
        }
        eyebrow="Step 3 · Scan QR"
        title="Scan the warden's QR"
        description="Point your camera at today's attendance QR. It scans by itself once the code is inside the frame."
      >
        <ul className="flex flex-col gap-2.5 text-left text-[13px] font-medium text-heading/60">
          {["Hold your phone steady, about 20–30 cm away", "Fit the whole QR inside the corners", "Avoid glare on the warden's screen"].map((tip, i) => (
            <li key={tip} className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-bold text-primary">{i + 1}</span>
              {tip}
            </li>
          ))}
        </ul>
      </StageShell>
    </StageCard>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* STEP 4B: PASSKEY VERIFICATION (when enforcement requires it)        */
/* ═══════════════════════════════════════════════════════════════════ */
function PasskeyVerifyStage({
  qrToken,
  onVerified,
  onAbortStage,
}: {
  qrToken: string;
  onVerified: (proof: PasskeyProof) => void;
  onAbortStage: (stage: Stage, data?: AttendanceResult, extra?: GeoExtra) => void;
}) {
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);
  const [localError, setLocalError] = useState<{ message: string; cancelled?: boolean } | null>(null);
  const [supported] = useState<boolean>(() =>
    typeof window !== "undefined" ? browserSupportsWebAuthn() : true
  );
  const inFlightRef = useRef(false);
  const handoffTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (handoffTimerRef.current !== null) {
        clearTimeout(handoffTimerRef.current);
      }
    };
  }, []);

  async function handleVerifyPasskey() {
    if (inFlightRef.current || verifying || verified) return;
    if (!browserSupportsWebAuthn()) {
      setLocalError({
        message:
          "This browser does not support WebAuthn passkeys. Open OASYS on your approved device browser.",
      });
      return;
    }

    inFlightRef.current = true;
    setVerifying(true);
    setLocalError(null);

    let completed = false;
    try {
      const optsRes = await fetchPasskeyApi<{
        challengeId: string;
        options: Parameters<typeof startAuthentication>[0]["optionsJSON"];
      }>("/api/passkeys/authenticate/options", {
        method: "POST",
        body: { qrToken },
      });

      if (!optsRes.ok) {
        if (optsRes.status === 401 || optsRes.code === "AUTH_EXPIRED" || optsRes.code === "UNAUTHORIZED") {
          onAbortStage("error", undefined, AUTH_EXPIRED_EXTRA);
          return;
        }
        if (optsRes.code === "INVALID_QR") {
          onAbortStage("invalid-qr");
          return;
        }
        if (optsRes.code === "SESSION_EXPIRED") {
          onAbortStage("session-expired");
          return;
        }
        if (optsRes.code === "ALREADY_MARKED") {
          onAbortStage("already-marked");
          return;
        }
        if (optsRes.code === "PASSKEY_NOT_CONFIGURED") {
          onAbortStage("passkey-unavailable", undefined, { message: optsRes.message });
          return;
        }
        if (optsRes.code === "PASSKEY_NOT_ENROLLED" || optsRes.code === "PASSKEY_PENDING_APPROVAL") {
          const isRevoked = optsRes.code === "PASSKEY_NOT_ENROLLED" && /revoked/i.test(optsRes.message);
          onAbortStage("passkey-not-ready", undefined, {
            title:
              optsRes.code === "PASSKEY_PENDING_APPROVAL"
                ? "Passkey Pending Approval"
                : isRevoked
                  ? "Passkey Revoked"
                  : "Approved Passkey Required",
            message: optsRes.message,
          });
          return;
        }
        if (optsRes.code === "PASSKEY_VERIFICATION_FAILED" && /replacement/i.test(optsRes.message)) {
          onAbortStage("passkey-not-ready", undefined, {
            title: "Replacement Passkey Required",
            message: optsRes.message,
          });
          return;
        }
        setLocalError({ message: optsRes.message });
        return;
      }

      let assertionResponse: Awaited<ReturnType<typeof startAuthentication>>;
      try {
        assertionResponse = await startAuthentication({
          optionsJSON: optsRes.data.options,
        });
      } catch (webAuthnErr) {
        const isCancelled = webAuthnErr instanceof Error && webAuthnErr.name === "NotAllowedError";
        setLocalError({
          message: describeWebAuthnError(webAuthnErr, "authentication"),
          cancelled: isCancelled,
        });
        return;
      }

      completed = true;
      setVerifying(false);
      setVerified(true);
      const proof: PasskeyProof = {
        challengeId: optsRes.data.challengeId,
        response: assertionResponse,
      };
      handoffTimerRef.current = setTimeout(() => {
        onVerified(proof);
      }, 360);
    } finally {
      if (!completed) {
        inFlightRef.current = false;
        setVerifying(false);
      }
    }
  }

  const visualStatus = verified
    ? "verified"
    : verifying
      ? "verifying"
      : localError || !supported
        ? "error"
        : "idle";

  return (
    <StageCard>
      <StageShell
        tone={verified ? "success" : localError || !supported ? "warning" : "primary"}
        visual={<VerifyVisual status={visualStatus} />}
        eyebrow="Step 4 · Passkey"
        title={verified ? "Identity Verified" : "Verify Your Identity"}
        description={
          verified
            ? "Device authentication succeeded. Completing your attendance check…"
            : "Confirm your identity using your device authentication."
        }
      >
        {!supported && (
          <p
            role="alert"
            className="w-full max-w-md rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-left text-[12.5px] font-semibold text-amber-800"
          >
            WebAuthn passkeys are not supported in this browser. Open OASYS on your approved phone browser.
          </p>
        )}
        {verified && (
          <div className="flex flex-wrap justify-center gap-2.5 lg:justify-start">
            <InfoChip icon={CheckCircle2} tone="success">
              Device passkey verified
            </InfoChip>
          </div>
        )}
        {localError && !verified && (
          <div
            role="alert"
            className={`flex w-full max-w-md items-start gap-2.5 rounded-2xl border px-4 py-3 text-left text-[12.5px] font-semibold ${
              localError.cancelled
                ? "border-amber-200 bg-amber-50/90 text-amber-800"
                : "border-rose-200 bg-rose-50/90 text-rose-700"
            }`}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{localError.message}</span>
          </div>
        )}
        <button
          type="button"
          onClick={handleVerifyPasskey}
          disabled={verifying || verified || !supported}
          className="btn btn-primary btn-lg mt-1 w-full sm:w-auto"
        >
          {verified ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : verifying ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : localError ? (
            <RotateCcw className="h-4 w-4" />
          ) : (
            <Fingerprint className="h-4 w-4" />
          )}
          {verified
            ? "Verified — Submitting…"
            : verifying
              ? "Verifying with device…"
              : localError
                ? "Retry Passkey Verification"
                : "Verify with Passkey"}
        </button>
      </StageShell>
    </StageCard>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* STEP 5: VERIFYING ATTENDANCE (backend call with GPS and QR payload) */
/* ═══════════════════════════════════════════════════════════════════ */
function VerifyingStage({
  qrToken,
  passkeyProof,
  geofence,
  onResult,
}: {
  qrToken: string;
  passkeyProof?: PasskeyProof | null;
  geofence: GeofenceConfig | null;
  onResult: (stage: Stage, data?: AttendanceResult, extra?: GeoExtra) => void;
}) {
  // Real progress, driven by what is actually happening (no timers):
  //   "locating"   → re-acquiring a fresh GPS fix (the one from the first check may be stale)
  //   "submitting" → POST /api/attendance/mark with the FRESH coordinates + scanned QR token
  const [phase, setPhase] = useState<"locating" | "submitting">("locating");
  const [locationText, setLocationText] = useState("Re-checking your current location…");

  const geofenceRef = useRef(geofence);
  const passkeyProofRef = useRef(passkeyProof);
  const onResultRef = useRef(onResult);
  useEffect(() => {
    geofenceRef.current = geofence;
    passkeyProofRef.current = passkeyProof;
    onResultRef.current = onResult;
  }, [geofence, passkeyProof, onResult]);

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
            ...(passkeyProofRef.current ? { passkey: passkeyProofRef.current } : {}),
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
        } else if (data?.code === "PASSKEY_NOT_CONFIGURED") {
          report("passkey-unavailable", undefined, { message: data?.message });
        } else if (data?.code === "PASSKEY_NOT_ENROLLED" || data?.code === "PASSKEY_PENDING_APPROVAL") {
          const isRevoked = data.code === "PASSKEY_NOT_ENROLLED" && /revoked/i.test(String(data?.message ?? ""));
          report("passkey-not-ready", undefined, {
            title:
              data.code === "PASSKEY_PENDING_APPROVAL"
                ? "Passkey Pending Approval"
                : isRevoked
                  ? "Passkey Revoked"
                  : "Approved Passkey Required",
            message: data?.message,
          });
        } else if (data?.code === "PASSKEY_REQUIRED") {
          report("verifying-passkey");
        } else if (data?.code === "PASSKEY_VERIFICATION_FAILED") {
          if (/replacement/i.test(String(data?.message ?? ""))) {
            report("passkey-not-ready", undefined, {
              title: "Replacement Passkey Required",
              message: data?.message,
            });
          } else {
            report("passkey-failed", undefined, { message: data?.message });
          }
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

  const hasPasskey = Boolean(passkeyProof);
  const steps = [
    ...(hasPasskey ? [{ label: "Device passkey verified", done: true, active: false }] : []),
    { label: locationText, done: phase === "submitting", active: phase === "locating" },
    {
      label: hasPasskey
        ? "Validating QR code, passkey & hostel geofence"
        : "Validating QR code & hostel geofence",
      done: false,
      active: phase === "submitting",
    },
    { label: "Recording attendance", done: false, active: false },
  ];

  return (
    <StageCard>
      <StageShell
        visual={<VerifyVisual status="verifying" />}
        eyebrow="Step 4 · Verify"
        title="Verifying your attendance"
        description="Re-checking your location and submitting your attendance. Please stay where you are…"
      >
        <ol aria-live="polite" className="flex w-full max-w-md flex-col gap-2.5">
          {steps.map((step, i) => (
            <li
              key={i}
              className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-left text-[13px] font-semibold transition-all duration-500 sm:text-[14px] ${
                step.done
                  ? "border-emerald-200/80 bg-emerald-50/70 text-emerald-700"
                  : step.active
                    ? "border-primary/20 bg-white/80 text-heading shadow-[0_8px_24px_-14px_rgba(110,66,245,0.6)]"
                    : "border-white/60 bg-white/35 text-heading/35"
              }`}
            >
              {step.done ? (
                <CheckCircle2 className="att-pop h-5 w-5 shrink-0 text-emerald-500" />
              ) : step.active ? (
                <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" />
              ) : (
                <CircleDot className="h-5 w-5 shrink-0 text-heading/20" />
              )}
              <span className="min-w-0">{step.label}</span>
            </li>
          ))}
        </ol>
      </StageShell>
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
    { icon: CheckCircle2, label: "Status", value: record.status === "late" ? "Late" : "Present", accent: record.status === "late" ? "late" : "ok" },
  ];

  return (
    <StageCard>
      <div className="grid grid-cols-1 lg:grid-cols-[1.05fr_1fr]">
        <StageShell
          stacked
          tone="success"
          visual={<SuccessVisual />}
          eyebrow="All done"
          title="Attendance Marked!"
          description={
            <>
              {greeting}, <span className="font-bold text-heading">{studentName}</span>. Your attendance has been recorded successfully.
            </>
          }
        >
          {record.passkeyVerified && (
            <div className="flex flex-wrap justify-center gap-2.5 lg:justify-start">
              <InfoChip icon={Fingerprint} tone="success">Passkey verified</InfoChip>
            </div>
          )}
          <button type="button" onClick={() => router.push("/dashboard/student")} className="btn btn-primary btn-lg mt-1 w-full sm:w-auto">
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </button>
        </StageShell>

        {/* Receipt */}
        <div className="border-t border-heading/5 px-5 pb-6 pt-5 sm:px-10 lg:border-l lg:border-t-0 lg:py-12">
          <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.12em] text-heading/40">Attendance receipt</p>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            {details.map((d, i) => (
              <div
                key={d.label}
                className={`att-rise flex flex-col gap-1.5 rounded-2xl border p-3 sm:p-3.5 ${
                  d.accent === "late" ? "border-amber-200 bg-amber-50/80" : d.accent ? "border-emerald-200 bg-emerald-50/80" : "border-white/70 bg-white/60"
                }`}
                style={{ animationDelay: `${0.45 + i * 0.07}s` }}
              >
                <span className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-heading/40">
                  <d.icon className={`h-3.5 w-3.5 ${d.accent === "late" ? "text-amber-500" : d.accent ? "text-emerald-500" : "text-primary/70"}`} />
                  {d.label}
                </span>
                <span className={`break-words text-[14px] font-bold ${d.accent === "late" ? "text-amber-600" : d.accent ? "text-emerald-600" : "text-heading"}`}>{d.value}</span>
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
    <StageCard>
      <StageShell
        tone="warning"
        visual={<SuccessVisual tone="warning" />}
        eyebrow="Already done"
        title="Attendance Already Marked"
        description="Your attendance has already been recorded for today. Nothing more to do!"
      >
        <div className="flex flex-wrap justify-center gap-2.5 lg:justify-start">
          <InfoChip icon={CalendarDays}>{dateStr}</InfoChip>
          <InfoChip icon={Clock}>{timeStr}</InfoChip>
          <InfoChip icon={CheckCircle2} tone="success">Present</InfoChip>
          {record?.passkeyVerified && (
            <InfoChip icon={Fingerprint} tone="success">Passkey verified</InfoChip>
          )}
        </div>
        <button type="button" onClick={() => router.push("/dashboard/student")} className="btn btn-primary btn-lg mt-1 w-full sm:w-auto">
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </button>
      </StageShell>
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
  canRetryPasskey = false,
  onRetryPasskey,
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
    | "passkey-not-ready"
    | "passkey-unavailable"
    | "passkey-failed"
    | "error";
  extra?: GeoExtra;
  allowedRadius?: number;
  maxAccuracy?: number;
  canRetryPasskey?: boolean;
  onRetryPasskey?: () => void;
  onRetry: () => void;
}) {
  const router = useRouter();

  const config: Record<
    typeof type,
    {
      icon: typeof XCircle;
      tone: Tone;
      title: string;
      desc: string;
    }
  > = {
    "no-session": {
      icon: XCircle,
      tone: "danger",
      title: "Attendance Unavailable",
      desc: "No active attendance session is currently available. Please check back when the warden starts attendance.",
    },
    "session-expired": {
      icon: AlertTriangle,
      tone: "warning",
      title: "Attendance QR Expired",
      desc: "This attendance session has ended or expired. Please ask your warden to start a new attendance session, then try again.",
    },
    "out-of-bounds": {
      icon: Navigation,
      tone: "danger",
      title: "Outside Hostel Geofence",
      desc: "You must be inside the hostel premises to mark attendance.",
    },
    "poor-accuracy": {
      icon: Wifi,
      tone: "warning",
      title: "Low GPS Accuracy",
      desc: "Your GPS accuracy is insufficient. Please move to an open area or enable high accuracy GPS and try again.",
    },
    "invalid-qr": {
      icon: QrCode,
      tone: "danger",
      title: "Invalid Attendance QR",
      desc: "QR is no longer valid. Please scan the current attendance QR.",
    },
    "camera-error": {
      icon: CameraOff,
      tone: "danger",
      title: "Camera Unavailable",
      desc: "Camera access is required to scan the attendance QR. Please allow camera permission in your browser settings (and close other apps using the camera), then try again.",
    },
    "permission-denied": {
      icon: MapPin,
      tone: "danger",
      title: "Location Permission Denied",
      desc: "Location access is required to verify that you are in the hostel. Please enable location permissions in your browser settings.",
    },
    "position-unavailable": {
      icon: MapPin,
      tone: "warning",
      title: "Location Unavailable",
      desc: "Unable to retrieve your GPS location. Please ensure your device location/GPS is switched on.",
    },
    "location-timeout": {
      icon: Clock,
      tone: "warning",
      title: "Location Check Timed Out",
      desc: "Obtaining GPS coordinates took too long. Please check your signal and try again.",
    },
    "passkey-not-ready": {
      icon: Fingerprint,
      tone: "warning",
      title: "Approved Passkey Required",
      desc: "An approved device passkey is required to mark attendance. Open the Passkey page or visit your Warden.",
    },
    "passkey-unavailable": {
      icon: AlertTriangle,
      tone: "warning",
      title: "Passkeys Unavailable",
      desc: "Passkeys are not available right now. Please contact the Warden.",
    },
    "passkey-failed": {
      icon: Fingerprint,
      tone: "danger",
      title: "Passkey Verification Failed",
      desc: "Your device passkey could not be verified. Please try again using your registered phone.",
    },
    error: {
      icon: XCircle,
      tone: "danger",
      title: "Something Went Wrong",
      desc: "We couldn't process your attendance. Please check your connection and try again.",
    },
  };

  const c = config[type] || config.error;
  const Icon = c.icon;
  const title = extra?.title ?? c.title;
  const desc = extra?.message ?? c.desc;

  return (
    <StageCard>
      <StageShell
        tone={c.tone}
        visual={<AlertVisual icon={Icon} tone={c.tone} />}
        eyebrow={c.tone === "danger" ? "Couldn't continue" : "Needs attention"}
        title={title}
        description={
          <>
            {desc}
            {type === "poor-accuracy" && (extra?.accuracy ?? 0) >= 1000 && (
              <span className="mt-2 block">
                Your device could not determine a precise location. For accurate attendance verification, please use a mobile device with location services enabled.
              </span>
            )}
          </>
        }
      >
        {type === "out-of-bounds" && extra?.distanceMeters !== undefined && (
          <div className="flex flex-wrap justify-center gap-2.5 lg:justify-start">
            <InfoChip icon={Navigation} tone="danger">Your distance {extra.distanceMeters} m</InfoChip>
            <InfoChip icon={CircleDot}>Allowed radius {extra.allowedRadius ?? allowedRadius ?? 0} m</InfoChip>
          </div>
        )}

        {type === "poor-accuracy" && extra?.accuracy !== undefined && (
          <div className="flex flex-wrap justify-center gap-2.5 lg:justify-start">
            <InfoChip icon={Wifi} tone="warning">Current accuracy ±{extra.accuracy} m</InfoChip>
            <InfoChip icon={CircleDot}>Required ≤ {extra.maxAccuracy ?? maxAccuracy ?? 200} m</InfoChip>
          </div>
        )}

        <div className="mt-1 flex w-full flex-col gap-2.5 sm:w-auto sm:flex-row">
          {type === "passkey-not-ready" && (
            <button
              type="button"
              onClick={() => router.push("/dashboard/student/passkey")}
              className="btn btn-primary btn-lg w-full sm:w-auto"
            >
              <Fingerprint className="h-4 w-4" />
              Open Passkey Page
            </button>
          )}
          {type === "passkey-failed" && canRetryPasskey && onRetryPasskey && (
            <button
              type="button"
              onClick={onRetryPasskey}
              className="btn btn-primary btn-lg w-full sm:w-auto"
            >
              <Fingerprint className="h-4 w-4" />
              Verify Passkey Again
            </button>
          )}
          <button
            type="button"
            onClick={onRetry}
            className={
              type === "passkey-not-ready" || (type === "passkey-failed" && canRetryPasskey && onRetryPasskey)
                ? "btn btn-glass btn-lg w-full sm:w-auto"
                : "btn btn-primary btn-lg w-full sm:w-auto"
            }
          >
            <RotateCcw className="h-4 w-4" />
            {type === "passkey-failed" && canRetryPasskey && onRetryPasskey ? "Start Over" : "Try Again"}
          </button>
          <button type="button" onClick={() => router.push("/dashboard/student")} className="btn btn-glass btn-lg w-full sm:w-auto">
            <ArrowLeft className="h-4 w-4" />
            Back to Dashboard
          </button>
        </div>
      </StageShell>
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
        "sa-dashboard-card w-full overflow-hidden rounded-[24px] border border-white/70 bg-white/[0.79] backdrop-blur-[30px] " +
        className
      }
    >
      {children}
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
/* STEP TRACKER POSITION                                             */
/* ═══════════════════════════════════════════════════════════════════ */
// Steps: 0 Session · 1 Location · 2 Scan QR · 3 Verify · 4 all done.
const PROGRESS_STEP: Partial<Record<Stage, number>> = {
  "checking-session": 0,
  "checking-location": 1,
  "location-verified": 2,
  "scanning-qr": 2,
  "verifying-passkey": 3,
  verifying: 3,
  success: 4,
  "already-marked": 4,
};

/** Which step a problem stopped, given the last step that was running. */
function failedStep(stage: Stage, lastStep: number): number {
  // The verify step re-checks GPS and the server re-checks the session and QR,
  // so any of those problems can also come from step 3.
  if (lastStep === 3) return 3;
  switch (stage) {
    case "no-session":
    case "session-expired":
      return 0;
    case "camera-error":
    case "invalid-qr":
      return 2;
    case "passkey-not-ready":
    case "passkey-unavailable":
    case "passkey-failed":
      return lastStep === 0 ? 0 : 3;
    case "out-of-bounds":
    case "poor-accuracy":
    case "permission-denied":
    case "position-unavailable":
    case "location-timeout":
      return 1;
    default:
      return lastStep;
  }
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
  const [passkeyState, setPasskeyState] = useState<AttendancePasskeyState | null>(null);
  const [passkeyProof, setPasskeyProof] = useState<PasskeyProof | null>(null);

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
      const pk = (data.passkey ?? null) as AttendancePasskeyState | null;
      setPasskeyState(pk);

      if (data.studentRecord) {
        setRecord(data.studentRecord);
        setStage("already-marked");
      } else if (!data.session) {
        // The warden has not started attendance today
        setStage("no-session");
      } else if (!data.hasActiveSession || !data.session.active || data.session.expired) {
        // A session exists but is expired/inactive (previously unreachable: it was shown as "no session")
        setStage("session-expired");
      } else if (!pk) {
        setGeoExtra({
          title: "Security Check Unavailable",
          message: "Unable to verify attendance passkey requirements. Please refresh the page and try again.",
        });
        setStage("error");
      } else if (pk.enforcement === "all" && pk.enrollment !== "approved") {
        const isPending = pk.enrollment === "pending_approval";
        const isRevoked = !isPending && pk.lastOutcome === "revoked";
        setGeoExtra({
          title: isPending
            ? "Passkey Pending Approval"
            : isRevoked
              ? "Passkey Revoked"
              : "Approved Passkey Required",
          message: isPending
            ? "Your passkey is pending Warden approval. Ask your Warden to approve it before marking attendance."
            : isRevoked
              ? "Your passkey was revoked. Open the Passkey page and ask your Warden to authorize a replacement."
              : "An approved passkey is required to mark attendance. Open the Passkey page and ask your Warden to authorize registration.",
        });
        setStage("passkey-not-ready");
      } else if (requiresPasskeyVerification(pk) && !pk.available) {
        setGeoExtra({ message: "Passkeys are not available right now. Please contact the Warden." });
        setStage("passkey-unavailable");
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

  const handleQrScanned = useCallback(
    (token: string) => {
      setQrToken(token);
      setPasskeyProof(null);
      if (requiresPasskeyVerification(passkeyState)) {
        setStage("verifying-passkey");
      } else {
        setStage("verifying");
      }
    },
    [passkeyState]
  );

  const handlePasskeyVerified = useCallback((proof: PasskeyProof) => {
    setPasskeyProof(proof);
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

  const handleRetryPasskey = useCallback(() => {
    setGeoExtra(undefined);
    setPasskeyProof(null);
    setStage("verifying-passkey");
  }, []);

  const handleRetry = useCallback(() => {
    setGeoExtra(undefined);
    setCoords(null);
    setQrToken("");
    setPasskeyProof(null);
    setDistanceMeters(0);
    setStage("checking-session");
    void checkSession();
  }, [checkSession]);

  // Step tracker: problems keep pointing at the step that was running.
  const [lastStep, setLastStep] = useState(0);
  const progressStep = PROGRESS_STEP[stage];
  if (progressStep !== undefined && progressStep !== lastStep) setLastStep(progressStep);
  const stepFailed = progressStep === undefined;
  const currentStep = progressStep ?? failedStep(stage, lastStep);

  return (
    <DashboardReveal ready={stage !== "checking-session"} className="flex w-full flex-col gap-4 pt-4 xl:gap-5 xl:pt-5">
      {/* Page header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-3 px-1 sm:gap-4">
          <button
            type="button"
            onClick={() => router.push("/dashboard/student")}
            aria-label="Back to Dashboard"
            className="btn btn-glass btn-icon shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <h1 className="text-[22px] font-bold leading-tight text-heading sm:text-[28px]">Mark Attendance</h1>
            <p className="mt-0.5 text-[13px] font-medium text-heading/50 sm:text-[14px]">
              Verify your location, scan the QR, done in seconds.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 px-1">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/60 px-3 py-1.5 text-[11.5px] font-semibold text-heading/65">
            <MapPin className="h-3.5 w-3.5 text-primary" />
            GPS geofence
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/60 px-3 py-1.5 text-[11.5px] font-semibold text-heading/65">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            Secure QR
          </span>
          {passkeyState?.required && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/70 bg-white/60 px-3 py-1.5 text-[11.5px] font-semibold text-heading/65">
              <Fingerprint className="h-3.5 w-3.5 text-primary" />
              Passkey check
            </span>
          )}
        </div>
      </div>

      <AttendanceStepper current={currentStep} failed={stepFailed} />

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

        {stage === "verifying-passkey" && (
          <PasskeyVerifyStage
            qrToken={qrToken}
            onVerified={handlePasskeyVerified}
            onAbortStage={handleVerifyResult}
          />
        )}

        {stage === "verifying" && (
          <VerifyingStage
            qrToken={qrToken}
            passkeyProof={passkeyProof}
            geofence={geofence}
            onResult={handleVerifyResult}
          />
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
          stage === "passkey-not-ready" ||
          stage === "passkey-unavailable" ||
          stage === "passkey-failed" ||
          stage === "error") && (
          <UnavailableStage
            type={stage}
            extra={geoExtra}
            allowedRadius={geofence?.radiusMeters}
            maxAccuracy={geofence?.maxAccuracyMeters}
            canRetryPasskey={Boolean(qrToken)}
            onRetryPasskey={handleRetryPasskey}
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

function statusTone(status: string) {
  const s = status.toLowerCase();
  if (s === "present") return { pill: "bg-emerald-500/10 text-emerald-600", icon: "bg-emerald-500/10 text-emerald-500" };
  if (s === "late") return { pill: "bg-amber-500/10 text-amber-600", icon: "bg-amber-500/10 text-amber-500" };
  return { pill: "bg-rose-500/10 text-rose-500", icon: "bg-rose-500/10 text-rose-500" };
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

      <StageCard className="p-3 sm:p-6">
        {/* Phones: one card per day */}
        <ul className="flex flex-col gap-2 sm:hidden">
          {history.map((rec) => (
            <li key={rec.id} className="flex items-center gap-3 rounded-2xl border border-white/70 bg-white/60 p-3">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${statusTone(rec.status).icon}`}>
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-bold text-heading">{rec.formattedDate || rec.date}</p>
                <p className="text-[12px] font-medium text-heading/50">
                  {rec.time}
                  {rec.distanceMeters !== undefined && <> · {rec.distanceMeters} m</>}
                </p>
              </div>
              <span className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold uppercase ${statusTone(rec.status).pill}`}>{rec.status}</span>
            </li>
          ))}
        </ul>

        <div className="hidden overflow-x-auto sm:block">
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
                    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${statusTone(rec.status).pill}`}>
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

