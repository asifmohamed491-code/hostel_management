"use client";

import { useRef, useState, type ComponentType } from "react";
import { gsap, useGSAP, prefersReducedMotion } from "@/lib/gsap-plugins";
import { useSessionStatus, useWardenAttendanceStats, type SessionStatus } from "@/hooks/useWardenAttendanceStats";

const SESSION_BADGE: Record<SessionStatus, { label: string; tone: string; dot: string }> = {
  active: { label: "Active", tone: "text-emerald-600 border-emerald-200", dot: "bg-emerald-500 animate-pulse" },
  expired: { label: "QR Expired", tone: "text-rose-600 border-rose-200", dot: "bg-rose-500" },
  none: { label: "Not Started", tone: "text-heading/60 border-white/70", dot: "bg-slate-400" },
};

export interface WelcomeChip {
  icon: ComponentType<{ className?: string }>;
  label: string;
}

export interface WelcomeHighlight {
  label: string;
  value: string;
  hint?: string;
  /** 0-100 — draws a small progress bar under the value. */
  progress?: number;
}

export interface WelcomeCardProps {
  /** Defaults to a time-of-day greeting (Good morning / afternoon / evening). */
  greeting?: string;
  name?: string;
  description?: string;
  /** Short role label shown in the eyebrow, e.g. "Warden". */
  role?: string;
  chips?: WelcomeChip[];
  /** Up to three headline numbers shown in a glass panel beside the greeting. */
  highlights?: WelcomeHighlight[];
}

function timeGreeting(date: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(date));
  if (hour < 12) return "Good morning,";
  if (hour < 17) return "Good afternoon,";
  return "Good evening,";
}

export function WelcomeCard({
  greeting,
  name = "Warden",
  description = "Here's today's snapshot — attendance, room occupancy, and open requests across the hostel.",
  role,
  chips = [],
  highlights = [],
}: WelcomeCardProps) {
  const welcomeRef = useRef<HTMLDivElement>(null);
  // Rendered on the client only (the dashboard is client-side), so the clock is safe to read here.
  const [now] = useState(() => new Date());
  const today = now.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" });
  const hasPanel = highlights.length > 0;

  useGSAP(
    () => {
      if (prefersReducedMotion()) {
        gsap.set(".welcome-line, .welcome-desc, .welcome-chip, .welcome-stat", { opacity: 1, y: 0 });
        return;
      }
      if (!welcomeRef.current) return;

      const scrollerEl = document.getElementById("dashboard-scroll-container") || undefined;
      const tl = gsap.timeline({
        defaults: { ease: "power3.out" },
        scrollTrigger: { trigger: welcomeRef.current, scroller: scrollerEl, start: "top 95%", once: true },
      });

      tl.fromTo(".welcome-line", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.8, stagger: 0.12 })
        .fromTo(".welcome-desc", { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.1 }, "-=0.45")
        .fromTo(".welcome-chip", { opacity: 0, y: 10, scale: 0.94 }, { opacity: 1, y: 0, scale: 1, duration: 0.45, stagger: 0.06 }, "-=0.35")
        .fromTo(".welcome-stat", { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.09 }, "-=0.5");
    },
    { scope: welcomeRef }
  );

  return (
    <div
      ref={welcomeRef}
      className={
        "welcome-card relative flex h-full flex-1 flex-col gap-6 overflow-hidden " +
        "rounded-[22px] border border-white/70 p-6 xl:p-8 " +
        "bg-gradient-to-br from-white/95 via-[#F4EFFF]/85 to-[#E9E1FF]/75 " +
        "shadow-[0_24px_60px_-34px_rgba(76,29,149,0.55)] backdrop-blur-[17.4px] " +
        (hasPanel ? "lg:flex-row lg:items-center lg:justify-between" : "justify-center")
      }
    >
      {/* Decoration: soft colour orbs and a faint dot grid fading out to the left. */}
      <span aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-[#8B5CF6]/25 blur-3xl" />
      <span aria-hidden className="pointer-events-none absolute -bottom-28 right-1/4 h-60 w-60 rounded-full bg-[#F0ABFC]/25 blur-3xl" />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:radial-gradient(rgba(110,66,245,0.22)_1px,transparent_1px)] [background-size:18px_18px] [mask-image:linear-gradient(to_left,black,transparent_65%)]"
      />

      <div className="relative min-w-0 flex-1">
        <p className="welcome-desc inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/70 px-3 py-1 text-[11.5px] font-semibold text-heading/60 shadow-[0_6px_18px_-12px_rgba(76,29,149,0.6)]">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400/70" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
          </span>
          {today}
          {role && (
            <>
              <span className="h-3 w-px bg-heading/15" aria-hidden />
              <span className="text-primary">{role}</span>
            </>
          )}
        </p>

        <h1 className="mt-4 leading-[1.1]">
          <span className="welcome-line block text-[18px] font-medium text-heading/55 xl:text-[22px]">
            {greeting ?? timeGreeting(now)}
          </span>
          <span className="welcome-line mt-1 block break-words bg-gradient-to-r from-[#2E1065] via-[#5B21B6] to-[#7C3AED] bg-clip-text pb-1 text-[32px] font-bold tracking-tight text-transparent xl:text-[44px]">
            {name}
          </span>
        </h1>

        <p className="welcome-desc mt-2 max-w-xl text-[13.5px] font-medium leading-relaxed text-heading/55 xl:text-[15px]">
          {description}
        </p>

        {chips.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {chips.map(({ icon: Icon, label }) => (
              <li
                key={label}
                className="welcome-chip flex items-center gap-1.5 rounded-full border border-white/80 bg-white/75 px-3 py-1.5 text-[12px] font-semibold text-heading/75 shadow-[0_6px_16px_-12px_rgba(76,29,149,0.6)]"
              >
                <Icon className="h-3.5 w-3.5 text-primary" />
                {label}
              </li>
            ))}
          </ul>
        )}
      </div>

      {hasPanel && (
        <dl className="relative grid w-full shrink-0 grid-cols-3 gap-2.5 rounded-[20px] border border-white/70 bg-white/55 p-2.5 shadow-[0_18px_40px_-28px_rgba(76,29,149,0.6)] backdrop-blur-md lg:w-auto lg:min-w-[380px] xl:min-w-[440px]">
          {highlights.slice(0, 3).map((item) => (
            <div key={item.label} className="welcome-stat flex min-w-0 flex-col justify-between rounded-2xl bg-white/80 px-2.5 py-3 sm:px-4 sm:py-4">
              <dt className="text-[9.5px] font-bold uppercase leading-tight tracking-normal text-heading/45 sm:text-[11px] sm:tracking-[0.12em]">{item.label}</dt>
              <dd className="mt-2">
                <span data-count className="block text-[22px] font-bold leading-none text-heading sm:text-[28px]">
                  {item.value}
                </span>
                {item.progress !== undefined ? (
                  <span className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-primary/10">
                    <span
                      data-bar
                      className="block h-full rounded-full bg-gradient-to-r from-[#7C4DFF] to-[#A78BFA]"
                      style={{ width: `${Math.max(0, Math.min(100, item.progress))}%` }}
                    />
                  </span>
                ) : null}
                {item.hint && <span className="mt-1.5 block text-[11px] font-medium leading-snug text-heading/50 sm:text-[11.5px]">{item.hint}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function TodayAttendanceCard() {
  const { stats, session } = useWardenAttendanceStats();
  const badge = SESSION_BADGE[useSessionStatus(session)];
  const todayAttendance = stats?.todayAttendance || {
    present: 0,
    late: 0,
    absent: 0,
    attendancePct: 0,
    lastUpdated: "—",
  };

  const size = 120;
  const strokeWidth = 11;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (todayAttendance.attendancePct / 100) * circumference;

  const todayStats = [
    { label: "Present", value: todayAttendance.present },
    { label: "Late", value: todayAttendance.late },
    { label: "Absent", value: todayAttendance.absent },
  ];

  return (
    <div
      className="today-card relative h-full flex-1 overflow-hidden rounded-[20px]"
      style={{
        backgroundImage:
          "radial-gradient(120% 140% at 0% 0%, #bfe9dd 0%, rgba(191,233,221,0) 45%), radial-gradient(120% 140% at 100% 100%, #f6b8d0 0%, rgba(246,184,208,0) 50%), radial-gradient(90% 120% at 80% 10%, #f3c98a 0%, rgba(243,201,138,0) 45%), linear-gradient(135deg, #8f6fe0 0%, #7c5cd6 45%, #6a49cf 100%)",
      }}
    >
      <div className="absolute inset-0 bg-white/10" />

      <div className="relative flex h-full flex-col p-5 xl:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[16px] font-bold leading-7 text-heading xl:text-[18px]">
              Today&apos;s Attendance
            </h2>

            <span className="flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[12px] font-bold text-emerald-700 shadow-xs">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
              </span>
              Live
            </span>
          </div>

          <span
            title="Today's QR attendance session"
            className={`flex items-center gap-1.5 rounded-full border bg-white/85 px-3 py-1 text-[11px] font-bold shadow-xs backdrop-blur-md ${badge.tone}`}
          >
            <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
            {badge.label}
          </span>
        </div>

        <p className="mt-0.5 text-[12.5px] font-semibold text-heading/60 xl:text-sm">
          Last updated on {todayAttendance.lastUpdated}
        </p>

        <div className="mt-4 flex flex-1 items-center justify-between gap-3 xl:mt-5 xl:gap-4">
          <div className="flex flex-1 flex-wrap gap-2.5 xl:gap-3">
            {todayStats.map((stat) => (
              <div
                key={stat.label}
                className="min-w-[80px] flex-1 rounded-xl border border-white/60 bg-white/30 px-4 py-2.5 backdrop-blur-[10.8px] xl:px-5 xl:py-3 transition-transform hover:scale-[1.02]"
              >
                <p className="text-[12.5px] font-semibold text-heading/70 xl:text-sm">
                  {stat.label}
                </p>
                <p data-count className="mt-0.5 text-xl font-bold text-heading xl:text-[26px]">
                  {stat.value}
                </p>
              </div>
            ))}
          </div>

          <div className="relative hidden shrink-0 items-center justify-center sm:flex xl:!h-[128px] xl:!w-[128px]">
            <svg width={size} height={size} className="-rotate-90 transform">
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke="rgba(255,255,255,0.4)"
                strokeWidth={strokeWidth}
                fill="transparent"
              />
              <circle
                data-ring
                className="transition-[stroke-dashoffset] duration-700 ease-out"
                cx={size / 2}
                cy={size / 2}
                r={radius}
                stroke="#5a34c9"
                strokeWidth={strokeWidth}
                strokeDasharray={circumference}
                strokeDashoffset={targetOffset}
                strokeLinecap="round"
                fill="transparent"
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span
                data-count
                className="text-xl font-bold leading-none text-heading xl:text-2xl"
              >
                {todayAttendance.attendancePct}%
              </span>
              <span className="mt-1 text-[10px] font-semibold tracking-tight text-heading/70 xl:text-[11px]">
                Attendance %
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function WelcomeAttendanceRow({ wardenName }: { wardenName: string }) {
  return (
    <div data-reveal-group className="flex h-full min-h-0 flex-col gap-4 lg:flex-row xl:gap-6">
      <WelcomeCard name={wardenName} role="Warden" />
      <TodayAttendanceCard />
    </div>
  );
}