// RadialProgress.tsx
//
// Shared circular progress ring (SVG stroke-dasharray) used across
// both the Warden and Student dashboards. This is the same GSAP
// animation architecture as the Warden dashboard's hand-rolled rings
// (see WelcomeAttendanceRow.tsx's TodayAttendanceCard and
// AttendanceRingChart.tsx): the ring stroke animates from empty to
// its target via ScrollTrigger, and the numeric label counts up in
// lockstep with it (both driven by the same GSAP timeline so they
// finish together) - moved into this shared component so every
// caller (Student's Attendance card, Attendance Overview card, etc.)
// gets that exact behavior for free instead of re-implementing it,
// and so a future Warden usage of this component would match too.
"use client";

import type { ReactNode } from "react";

interface RadialProgressProps {
  value: number;
  size: number;
  strokeWidth?: number;
  trackColor?: string;
  progressColor?: string;
  className?: string;
  /**
   * When set, the ring renders its own centered count-up label (same
   * "0 -> target%" behavior as AttendanceRingChart) instead of
   * relying on `children`. Pass the className that should style the
   * number (children is still available underneath for secondary
   * text, e.g. a caption line).
   */
  valueClassName?: string;
  /** Optional caption rendered under the animated number. */
  label?: string;
  children?: ReactNode;
}

export function RadialProgress({
  value,
  size,
  strokeWidth = 12,
  trackColor = "rgba(124,92,214,0.15)",
  progressColor = "#7c5cd6",
  className,
  valueClassName,
  label,
  children,
}: RadialProgressProps) {
  const clampedValue = Math.min(Math.max(value, 0), 100);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (clampedValue / 100) * circumference;
  const center = size / 2;

  return (
    <div
      className={className}
      style={{ width: size, height: size, position: "relative" }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={trackColor}
          strokeWidth={strokeWidth}
        />
        <circle
          data-ring
          className="transition-[stroke-dashoffset] duration-700 ease-out"
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={progressColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={targetOffset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children ?? (
          <span data-count className={valueClassName}>
            {Math.round(clampedValue)}%
          </span>
        )}
        {label && (
          <span className="mt-0.5 text-[10px] font-semibold tracking-tight text-heading/70">
            {label}
          </span>
        )}
      </div>
    </div>
  );
}