// components/dashboard/content/student/AttendanceFlowUI.tsx
//
// Presentation pieces for the student "Mark Attendance" flow: the step tracker,
// the shared stage layout and the animated hero visual of each stage. No data or
// GPS/QR logic lives here (that stays in StudentAttendance.tsx). The motion is
// CSS only (the .att-* keyframes in globals.css), and it stops for reduced motion.
"use client";

import type { ReactNode } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Fingerprint,
  MapPin,
  QrCode,
  ShieldCheck,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/cn";

export type Tone = "primary" | "success" | "warning" | "danger";

const TONE = {
  primary: { text: "text-primary", soft: "bg-primary/10", ring: "border-primary/25", aura: "rgba(110,66,245,0.22)" },
  success: { text: "text-emerald-500", soft: "bg-emerald-500/10", ring: "border-emerald-500/25", aura: "rgba(16,185,129,0.22)" },
  warning: { text: "text-amber-500", soft: "bg-amber-500/10", ring: "border-amber-500/25", aura: "rgba(245,158,11,0.22)" },
  danger: { text: "text-rose-500", soft: "bg-rose-500/10", ring: "border-rose-500/25", aura: "rgba(244,63,94,0.2)" },
} satisfies Record<Tone, { text: string; soft: string; ring: string; aura: string }>;

/* ─── Step tracker ─────────────────────────────────────────────────── */

const STEPS: Array<{ label: string; icon: LucideIcon }> = [
  { label: "Session", icon: CalendarClock },
  { label: "Location", icon: MapPin },
  { label: "Scan QR", icon: QrCode },
  { label: "Verify", icon: Fingerprint },
];

/**
 * `current` is the step being worked on (STEPS.length when all are done).
 * `failed` marks `current` as the step that stopped the flow.
 */
export function AttendanceStepper({ current, failed = false }: { current: number; failed?: boolean }) {
  const progress = Math.min(current, STEPS.length - 1) / (STEPS.length - 1);
  return (
    <nav aria-label="Attendance progress" className="att-stepper sa-dashboard-card rounded-[20px] border border-white/60 bg-white/70 px-4 py-4 backdrop-blur-[20px] sm:px-8 sm:py-5">
      <ol className="relative flex items-start justify-between">
        {/* Track behind the nodes, centred on them */}
        <span aria-hidden className="absolute inset-x-[12.5%] top-[17px] h-[3px] rounded-full bg-heading/[0.07] sm:top-[19px]">
          <span
            className={cn(
              "absolute inset-0 origin-left rounded-full transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]",
              failed ? "bg-gradient-to-r from-primary to-rose-400" : "bg-gradient-to-r from-primary-light via-primary to-emerald-400"
            )}
            style={{ transform: `scaleX(${progress})` }}
          />
        </span>

        {STEPS.map((step, i) => {
          const state = i < current ? "done" : i === current ? (failed ? "failed" : "active") : "todo";
          const Icon = state === "done" ? Check : state === "failed" ? X : step.icon;
          return (
            <li
              key={step.label}
              aria-current={state === "active" ? "step" : undefined}
              className="relative z-[1] flex w-1/4 flex-col items-center gap-1.5"
            >
              <span
                className={cn(
                  "relative flex h-9 w-9 items-center justify-center rounded-full border transition-all duration-500 sm:h-10 sm:w-10",
                  state === "done" && "border-emerald-400 bg-emerald-500 text-white shadow-[0_6px_16px_-6px_rgba(16,185,129,0.7)]",
                  state === "active" && "border-primary/30 bg-gradient-to-br from-primary-light to-primary-dark text-white shadow-[0_8px_20px_-6px_rgba(110,66,245,0.75)]",
                  state === "failed" && "border-rose-300 bg-rose-500 text-white shadow-[0_6px_16px_-6px_rgba(244,63,94,0.7)]",
                  state === "todo" && "border-heading/10 bg-white text-heading/30"
                )}
              >
                {state === "active" && <span aria-hidden className="att-node-pulse absolute inset-0 rounded-full" />}
                <Icon className={cn("h-4 w-4 sm:h-[18px] sm:w-[18px]", state !== "todo" && "att-pop")} strokeWidth={2.4} key={state} />
              </span>
              <span
                className={cn(
                  "text-[11px] font-semibold transition-colors sm:text-[12.5px]",
                  state === "todo" ? "text-heading/35" : state === "failed" ? "text-rose-500" : "text-heading/80"
                )}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ─── Stage layout ─────────────────────────────────────────────────── */

export function StageShell({
  tone = "primary",
  visual,
  wideVisual = false,
  stacked = false,
  eyebrow,
  title,
  description,
  children,
}: {
  tone?: Tone;
  visual: ReactNode;
  /** Camera preview: the visual takes the larger column on desktop. */
  wideVisual?: boolean;
  /** Visual above the copy at every size (for a half-width column). */
  stacked?: boolean;
  eyebrow?: string;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "relative grid items-center gap-6 overflow-hidden px-5 py-7 sm:gap-8 sm:px-10 sm:py-10 lg:gap-12 lg:px-14 lg:py-14",
        stacked ? "lg:gap-8" : wideVisual ? "lg:grid-cols-[minmax(0,460px)_1fr]" : "lg:grid-cols-[260px_1fr] xl:grid-cols-[300px_1fr]"
      )}
    >
      {/* Soft coloured light behind the visual */}
      <span
        aria-hidden
        className="pointer-events-none absolute -left-24 -top-24 h-[380px] w-[380px] rounded-full blur-3xl"
        style={{ background: `radial-gradient(circle, ${TONE[tone].aura}, transparent 70%)` }}
      />
      <div className="relative flex justify-center">{visual}</div>
      <div className={cn("att-copy relative flex flex-col items-center gap-4 text-center", !stacked && "lg:items-start lg:text-left")}>
        <div className={cn("flex flex-col items-center gap-2", !stacked && "lg:items-start")}>
          {eyebrow && (
            <span className={cn("rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em]", TONE[tone].soft, TONE[tone].text)}>
              {eyebrow}
            </span>
          )}
          <h2 className="text-[22px] font-bold leading-tight text-heading sm:text-[26px] lg:text-[30px]">{title}</h2>
          {description && (
            <p className="max-w-xl text-[14px] font-medium leading-relaxed text-heading/55 sm:text-[15px]">{description}</p>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

/** Small glass fact chip used under the stage copy. */
export function InfoChip({ icon: Icon, children, tone = "primary" }: { icon: LucideIcon; children: ReactNode; tone?: Tone }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-xl border border-white/70 bg-white/60 px-3.5 py-2 text-[12.5px] font-semibold text-heading/75 shadow-[0_4px_14px_-8px_rgba(76,29,149,0.35)] sm:text-[13px]">
      <Icon className={cn("h-4 w-4 shrink-0", TONE[tone].text)} />
      {children}
    </span>
  );
}

/* ─── Hero visuals ─────────────────────────────────────────────────── */

const VISUAL = "relative flex h-44 w-44 shrink-0 items-center justify-center sm:h-52 sm:w-52 xl:h-60 xl:w-60";

/** Step 1: looking for today's session. */
export function SessionVisual() {
  return (
    <div className={VISUAL} aria-hidden>
      <span className="att-spin absolute inset-0 rounded-full border-2 border-dashed border-primary/25" />
      <span className="att-spin-rev absolute inset-[14%] rounded-full border-[3px] border-transparent border-t-primary border-r-primary/40" />
      <span className="absolute inset-[28%] rounded-[28%] bg-gradient-to-br from-primary-light to-primary-dark shadow-[0_18px_40px_-12px_rgba(110,66,245,0.7)]" />
      <CalendarClock className="att-breathe relative h-10 w-10 text-white sm:h-12 sm:w-12" />
    </div>
  );
}

/** Step 2: GPS radar. Each reading lights a satellite dot around the dish. */
export function RadarVisual({ readings }: { readings: number }) {
  const dots = Math.min(readings, 6);
  return (
    <div className={VISUAL} aria-hidden>
      <span className="att-radar-dish absolute inset-0 rounded-full border border-primary/20" />
      <span className="att-sweep absolute inset-0 rounded-full" />
      {[0, 1, 2].map((i) => (
        <span key={i} className="att-ripple absolute inset-[30%] rounded-full border-2 border-primary/50" style={{ animationDelay: `${i * 0.8}s` }} />
      ))}
      {Array.from({ length: dots }, (_, i) => (
        <span key={i} className="absolute inset-0" style={{ transform: `rotate(${i * 60 + 25}deg)` }}>
          <span
            className="att-sat absolute left-1/2 -ml-[5px] h-2.5 w-2.5 rounded-full bg-primary shadow-[0_0_12px_2px_rgba(110,66,245,0.6)]"
            style={{ top: `${6 + (i % 2) * 8}%` }}
          />
        </span>
      ))}
      <span className="att-shadow absolute top-[60%] h-2.5 w-10 rounded-[50%] bg-heading/20 blur-[2px]" />
      <span className="att-bob relative -mt-4 flex h-14 w-14 items-center justify-center rounded-full rounded-br-none bg-gradient-to-br from-primary-light to-primary-dark shadow-[0_14px_30px_-10px_rgba(110,66,245,0.8)] [transform:rotate(45deg)] sm:h-16 sm:w-16">
        <span className="h-4 w-4 rounded-full bg-white" />
      </span>
    </div>
  );
}

/** How good the current GPS fix is, as a bar (only transform animates). */
export function SignalMeter({ accuracy, readings }: { accuracy: number | null; readings: number }) {
  const quality = accuracy === null ? 0 : Math.max(0.08, Math.min(1, 1 - (accuracy - 10) / 290));
  const label = accuracy === null ? "Searching" : accuracy <= 30 ? "Excellent" : accuracy <= 80 ? "Good" : accuracy <= 200 ? "Fair" : "Weak";
  const color = accuracy === null ? "from-primary/40 to-primary/60" : accuracy <= 80 ? "from-emerald-400 to-emerald-500" : accuracy <= 200 ? "from-amber-300 to-amber-500" : "from-rose-300 to-rose-500";
  return (
    <div className="w-full max-w-sm rounded-2xl border border-white/70 bg-white/55 p-3.5 text-left shadow-[0_6px_20px_-12px_rgba(76,29,149,0.4)]">
      <div className="flex items-center justify-between text-[12px] font-semibold">
        <span className="text-heading/55">GPS signal</span>
        <span className="text-heading/80">
          {label}
          {accuracy !== null && <span className="ml-1.5 text-heading/40">±{accuracy} m</span>}
        </span>
      </div>
      <div className="relative mt-2 h-2 overflow-hidden rounded-full bg-heading/[0.07]">
        <span
          className={cn("absolute inset-0 origin-left rounded-full bg-gradient-to-r transition-transform duration-700 ease-out", color, accuracy === null && "att-indeterminate")}
          style={accuracy === null ? undefined : { transform: `scaleX(${quality})` }}
        />
      </div>
      <p className="mt-2 text-[11.5px] font-medium text-heading/40">
        {readings > 0 ? `${readings} ${readings === 1 ? "reading" : "readings"} collected` : "Waiting for the first reading"}
      </p>
    </div>
  );
}

/** Step 2 done: the hostel zone with "you" inside it. */
export function ZoneVisual({ distanceMeters, radiusMeters }: { distanceMeters: number; radiusMeters: number }) {
  const ratio = radiusMeters > 0 ? Math.min(distanceMeters / radiusMeters, 1) : 0;
  // Place the marker along a 45° line, scaled into the zone circle (radius 40% of the box).
  const offset = ratio * 40 * Math.SQRT1_2;
  return (
    <div className={VISUAL} aria-hidden>
      <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
        <circle cx="50" cy="50" r="40" className="fill-emerald-400/10" />
        <circle cx="50" cy="50" r="40" pathLength={1} className="att-draw fill-none stroke-emerald-500/70" strokeWidth="1.2" strokeDasharray="1" />
        <circle cx="50" cy="50" r="26" className="fill-none stroke-emerald-500/20" strokeWidth="0.6" strokeDasharray="2 2" />
      </svg>
      <span className="att-pop absolute left-1/2 top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-lg bg-white text-[9px] font-black text-emerald-600 shadow-md">
        H
      </span>
      <span
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ marginLeft: `${offset}%`, marginTop: `${-offset}%` }}
      >
        <span className="att-ripple absolute inset-0 rounded-full border-2 border-primary/50" />
        <span className="att-pop relative block h-4 w-4 rounded-full border-[3px] border-white bg-primary shadow-[0_0_0_4px_rgba(110,66,245,0.2)]" />
      </span>
      <span className="att-pop absolute bottom-[6%] right-[6%] flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500 text-white shadow-[0_10px_24px_-8px_rgba(16,185,129,0.8)] [animation-delay:0.35s]">
        <Check className="h-6 w-6" strokeWidth={3} />
      </span>
    </div>
  );
}

/** Corner brackets and a sweeping line over the camera preview. */
export function ScannerFrame() {
  return (
    <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 aspect-square h-[85%] max-w-[85%] -translate-x-1/2 -translate-y-1/2">
      {["left-0 top-0 border-l-4 border-t-4 rounded-tl-2xl", "right-0 top-0 border-r-4 border-t-4 rounded-tr-2xl", "bottom-0 left-0 border-b-4 border-l-4 rounded-bl-2xl", "bottom-0 right-0 border-b-4 border-r-4 rounded-br-2xl"].map((c) => (
        <span key={c} className={cn("absolute h-9 w-9 border-white drop-shadow-[0_0_6px_rgba(110,66,245,0.9)]", c)} />
      ))}
      <span className="att-scanline absolute inset-x-3 inset-y-0">
        <span className="absolute inset-x-0 top-0 h-[3px] rounded-full bg-gradient-to-r from-transparent via-primary-light to-transparent shadow-[0_0_16px_4px_rgba(139,92,246,0.7)]" />
      </span>
    </span>
  );
}

/** Step 4: fingerprint / passkey verification visual. */
export function VerifyVisual({
  status = "verifying",
}: {
  status?: "idle" | "verifying" | "verified" | "error";
}) {
  if (status === "verified") {
    return (
      <div className={VISUAL} aria-hidden>
        <span className="att-ripple-slow absolute inset-[14%] rounded-full border-2 border-emerald-500/35" />
        <span className="absolute inset-[14%] rounded-full bg-emerald-500/10" />
        <span className="att-pop relative flex h-[56%] w-[56%] items-center justify-center rounded-[30%] bg-white shadow-[0_18px_40px_-14px_rgba(16,185,129,0.5)]">
          <ShieldCheck className="h-[58%] w-[58%] text-emerald-500" strokeWidth={1.8} />
        </span>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className={VISUAL} aria-hidden>
        <span className="att-ripple-slow absolute inset-[16%] rounded-full border-2 border-amber-500/30" />
        <span className="absolute inset-[16%] rounded-full bg-amber-500/10" />
        <span className="att-shake relative flex h-[52%] w-[52%] items-center justify-center rounded-[30%] bg-white shadow-[0_18px_40px_-16px_rgba(245,158,11,0.45)]">
          <AlertTriangle className="h-[52%] w-[52%] text-amber-500" strokeWidth={1.9} />
        </span>
      </div>
    );
  }

  const active = status === "verifying";

  return (
    <div className={VISUAL} aria-hidden>
      {active ? (
        <>
          <span className="att-spin absolute inset-[4%] rounded-full border-[3px] border-transparent border-l-primary/60 border-t-primary" />
          <span className="att-spin-rev absolute inset-[13%] rounded-full border-2 border-dashed border-primary/25" />
          <span className="att-ripple absolute inset-[22%] rounded-full border-2 border-primary/35" />
        </>
      ) : (
        <>
          <span className="att-spin absolute inset-[6%] rounded-full border-2 border-dashed border-primary/25" />
          <span className="absolute inset-[16%] rounded-full bg-primary/[0.06]" />
        </>
      )}
      <span className="relative flex h-[58%] w-[58%] items-center justify-center overflow-hidden rounded-[30%] bg-white/85 shadow-[0_18px_40px_-14px_rgba(110,66,245,0.55)]">
        <Fingerprint
          className={cn("h-[62%] w-[62%] text-primary", !active && "att-breathe")}
          strokeWidth={1.6}
        />
        {active && (
          <span className="att-scanline absolute inset-0">
            <span className="absolute inset-x-0 -top-1/3 h-1/3 bg-gradient-to-b from-transparent via-primary/25 to-transparent" />
          </span>
        )}
      </span>
    </div>
  );
}

/** Success: the ring and tick draw on, then a burst of sparks. */
export function SuccessVisual({ tone = "success" }: { tone?: "success" | "warning" }) {
  const stroke = tone === "success" ? "stroke-emerald-500" : "stroke-amber-500";
  const spark = tone === "success" ? "bg-emerald-400" : "bg-amber-400";
  return (
    <div className={VISUAL} aria-hidden>
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className="absolute inset-0" style={{ transform: `rotate(${i * 30}deg)` }}>
          <span
            className={cn("att-burst absolute left-1/2 top-1/2 -ml-1 -mt-1 h-2 w-2 rounded-full", i % 3 === 0 ? "bg-primary-light" : spark)}
            style={{ animationDelay: `${0.55 + (i % 4) * 0.04}s` }}
          />
        </span>
      ))}
      <span className={cn("absolute inset-[16%] rounded-full", tone === "success" ? "bg-emerald-500/10" : "bg-amber-500/10")} />
      <svg viewBox="0 0 100 100" className="relative h-[72%] w-[72%] -rotate-90">
        <circle cx="50" cy="50" r="44" pathLength={1} strokeDasharray="1" className={cn("att-draw fill-white/70", stroke)} strokeWidth="5" strokeLinecap="round" />
      </svg>
      <svg viewBox="0 0 100 100" className="absolute h-[72%] w-[72%]">
        <path d="M30 52 L44 66 L71 37" pathLength={1} strokeDasharray="1" className={cn("att-draw att-draw-late fill-none", stroke)} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/** Problems: the icon shakes in once, with a soft halo. */
export function AlertVisual({ icon: Icon, tone }: { icon: LucideIcon; tone: Tone }) {
  return (
    <div className={VISUAL} aria-hidden>
      <span className={cn("att-ripple-slow absolute inset-[18%] rounded-full border-2", TONE[tone].ring)} />
      <span className={cn("absolute inset-[18%] rounded-full", TONE[tone].soft)} />
      <span className="att-shake relative flex h-[46%] w-[46%] items-center justify-center rounded-[30%] bg-white shadow-[0_18px_40px_-16px_rgba(76,29,149,0.45)]">
        <Icon className={cn("h-[52%] w-[52%]", TONE[tone].text)} strokeWidth={2} />
      </span>
    </div>
  );
}
