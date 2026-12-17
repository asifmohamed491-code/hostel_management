"use client";

// Pieces shared by the Student and Warden Food Feedback pages.
import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronRight, Info, RotateCcw, Star, UserCog } from "lucide-react";

import type { PersonaSwitcher } from "@/hooks/useFeedbackIdentity";
import { cn } from "@/lib/cn";
import {
  STATUSES,
  STATUS_LABEL,
  isPersonaId,
  type CardStatus,
  type FeedbackStatus,
} from "@/lib/food-feedback";
import { formatDate } from "@/lib/food-menu";

export { FIELD, GLASS, PRIMARY } from "@/components/dashboard/content/rules/RulesParts";
import { FIELD, GLASS } from "@/components/dashboard/content/rules/RulesParts";

// ---------------------------------------------------------------------------------------------
// Stars
// ---------------------------------------------------------------------------------------------
interface StarRatingProps {
  value: number;
  onChange: (value: number) => void;
  /** Accessible name of the group, e.g. "Taste". */
  label: string;
  size?: "md" | "lg";
  invalid?: boolean;
  errorId?: string;
}

/** Interactive 1 to 5 star input: a radio group, so it works with a keyboard and screen readers. */
export function StarRating({ value, onChange, label, size = "md", invalid = false, errorId }: StarRatingProps) {
  const [hover, setHover] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = hover || value;

  function choose(next: number) {
    onChange(next);
    buttons.current[next - 1]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    choose(Math.min(5, Math.max(1, value + step)));
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? errorId : undefined}
      onKeyDown={onKeyDown}
      onMouseLeave={() => setHover(0)}
      className="flex items-center"
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          ref={(node) => {
            buttons.current[n - 1] = node;
          }}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
          tabIndex={value === n || (value === 0 && n === 1) ? 0 : -1}
          onClick={() => onChange(n)}
          onMouseEnter={() => setHover(n)}
          className={cn(
            "flex items-center justify-center rounded-lg transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
            size === "lg" ? "h-10 w-10" : "h-9 w-9"
          )}
        >
          <Star
            aria-hidden
            className={cn(
              size === "lg" ? "h-7 w-7" : "h-[22px] w-[22px]",
              n <= shown ? "fill-amber-400 text-amber-400" : "fill-transparent text-slate-300"
            )}
          />
        </button>
      ))}
    </div>
  );
}

/** Read-only stars. */
export function RatingStars({ value, size = "sm", showValue = false }: { value: number; size?: "sm" | "md"; showValue?: boolean }) {
  return (
    <span role="img" aria-label={`${value} out of 5 stars`} className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden
          className={cn(size === "md" ? "h-[18px] w-[18px]" : "h-3.5 w-3.5", n <= value ? "fill-amber-400 text-amber-400" : "fill-transparent text-slate-300")}
        />
      ))}
      {showValue && <span className="ml-1.5 text-[12.5px] font-semibold tabular-nums text-heading">{value}/5</span>}
    </span>
  );
}

// ---------------------------------------------------------------------------------------------
// Badges
// ---------------------------------------------------------------------------------------------
const BADGE = "whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold";

const STATUS_TONE: Record<FeedbackStatus, string> = {
  pending_review: "border-amber-300 bg-amber-50 text-amber-800",
  reviewed: "border-sky-200 bg-sky-50 text-sky-700",
  responded: "border-emerald-200 bg-emerald-50 text-emerald-700",
};

/** The lifecycle status, identical on both dashboards. */
export function StatusBadge({ status }: { status: FeedbackStatus }) {
  return <span className={cn(BADGE, STATUS_TONE[status])}>{STATUS_LABEL[status]}</span>;
}

const CARD_TONE: Record<CardStatus, string> = {
  not_submitted: "border-slate-200 bg-slate-100 text-slate-600",
  submitted: "border-sky-200 bg-sky-50 text-sky-700",
  responded: "border-emerald-200 bg-emerald-50 text-emerald-700",
};
const CARD_LABEL: Record<CardStatus, string> = { not_submitted: "Not Submitted", submitted: "Submitted", responded: "Responded" };

/** What a Student's meal card shows. */
export function CardStatusBadge({ status }: { status: CardStatus }) {
  return <span className={cn(BADGE, CARD_TONE[status])}>{CARD_LABEL[status]}</span>;
}

/** Marks built-in demo entries so nobody mistakes them for real feedback. */
export function SampleTag() {
  return <span className="rounded-full border border-slate-200 bg-white/70 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-heading/50">Sample</span>;
}

// ---------------------------------------------------------------------------------------------
// Page chrome
// ---------------------------------------------------------------------------------------------
export function PageHeader({ home, subtitle, date }: { home: string; subtitle: string; date: string }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-[22px] font-semibold text-heading xl:text-[28px]">Food Feedback</h1>
        <p className="mt-1 text-[13px] font-medium text-heading/55">{subtitle}</p>
        <nav aria-label="Breadcrumb" className="mt-1.5 flex items-center gap-1.5 text-[12.5px] font-medium text-heading/45">
          <Link href={home} className="hover:text-primary">
            Dashboard
          </Link>
          <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          <span aria-current="page" className="text-heading/70">
            Food Feedback
          </span>
        </nav>
        <p className="mt-2 text-[14px] font-semibold text-primary">
          {formatDate(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
        </p>
      </div>
    </div>
  );
}

/** States the limits of the Phase 1 preview, offers a reset, and hosts the development-only switcher. */
export function PreviewNotice({ onReset, switcher }: { onReset: () => void; switcher: PersonaSwitcher | null }) {
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/[0.06] px-4 py-3">
      <div className="flex items-start gap-2.5">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
        <p className="text-[12.5px] font-medium text-heading/70">
          <span className="font-semibold text-heading">Preview data (Phase 1).</span> Feedback is shared between the Student and
          Warden pages, but it is kept only in this browser tab. It is not saved to a database, is not shared with other devices or
          browsers, and is cleared when the tab is closed. Entries tagged Sample are built-in demo data.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {switcher && (
          <label className="flex w-full flex-wrap items-center gap-2 text-[12px] font-semibold text-heading/70 sm:w-auto">
            <span className="inline-flex items-center gap-1.5">
              <UserCog className="h-3.5 w-3.5 text-primary" aria-hidden />
              Preview identity (development only)
            </span>
            <select
              value={switcher.active ?? ""}
              onChange={(e) => switcher.select(isPersonaId(e.target.value) ? e.target.value : null)}
              className={cn(FIELD, "min-w-0 sm:!w-auto sm:min-w-[230px]")}
            >
              <option value="">{switcher.accountLabel}</option>
              {switcher.options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label} - {o.detail}
                </option>
              ))}
            </select>
          </label>
        )}
        {confirming ? (
          <span className="flex items-center gap-2">
            <span className="text-[12px] font-semibold text-heading/70">Discard all preview changes?</span>
            <button
              type="button"
              className={GLASS}
              onClick={() => {
                onReset();
                setConfirming(false);
              }}
            >
              Yes, reset
            </button>
            <button type="button" className={GLASS} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </span>
        ) : (
          <button type="button" className={GLASS} onClick={() => setConfirming(true)}>
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Reset preview data
          </button>
        )}
      </div>
    </div>
  );
}

/** Pending Review, Reviewed, then Responded. */
export function StatusStepper({ status }: { status: FeedbackStatus }) {
  const current = STATUSES.indexOf(status);
  return (
    <ol aria-label="Feedback progress" className="flex items-center">
      {STATUSES.map((s, i) => {
        const done = i <= current;
        return (
          <li key={s} className="flex flex-1 items-center last:flex-none">
            <span className="flex flex-col items-center gap-1">
              <span
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full border text-white",
                  done ? "border-primary bg-primary" : "border-slate-300 bg-white"
                )}
              >
                {done && <Check className="h-3.5 w-3.5" aria-hidden />}
              </span>
              <span className={cn("text-[11px] font-semibold", done ? "text-heading" : "text-heading/40")}>{STATUS_LABEL[s]}</span>
            </span>
            {i < STATUSES.length - 1 && <span className={cn("mx-2 mb-4 h-0.5 flex-1", i < current ? "bg-primary" : "bg-slate-200")} />}
          </li>
        );
      })}
    </ol>
  );
}

export const FeedbackSkeleton = () => (
  <div aria-busy="true" aria-label="Loading food feedback" className="mt-4 h-[360px] animate-pulse rounded-[22px] bg-white/50" />
);

/** Shown if /api/auth/me does not give an account of the expected role. */
export function IdentityProblem({ role }: { role: "student" | "warden" }) {
  return (
    <div role="alert" className="rounded-xl border border-amber-300/70 bg-amber-50/90 px-3.5 py-2.5 text-[12.5px] font-semibold text-amber-800">
      We could not identify your {role} account. Please sign in again.
    </div>
  );
}
