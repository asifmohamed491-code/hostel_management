"use client";

// Read-only details of one feedback entry, used by the Student and Warden dialogs.
// `showStudent` adds the student's identity block, which only Wardens see.
import type { ReactNode } from "react";

import {
  RatingStars,
  SampleTag,
  StatusBadge,
  StatusStepper,
} from "@/components/dashboard/content/food-feedback/FeedbackParts";
import {
  DETAIL_KEYS,
  RATING_LABEL,
  editedAfterWarden,
  formatDateTime,
  formatDay,
  mealLabel,
  type FoodFeedback,
} from "@/lib/food-feedback";
import { formatTime } from "@/lib/food-menu";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-[13px] font-semibold text-heading">{title}</h3>
      {children}
    </section>
  );
}

function Facts({ rows }: { rows: [string, ReactNode, boolean?][] }) {
  return (
    <dl className="grid grid-cols-2 gap-2">
      {rows.map(([label, value, wide]) => (
        <div key={label} className={`rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 ${wide ? "col-span-2" : ""}`}>
          <dt className="text-[11px] font-medium text-heading/45">{label}</dt>
          <dd className="mt-0.5 break-words text-[12.5px] font-semibold text-heading">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function FeedbackDetails({ entry: f, showStudent }: { entry: FoodFeedback; showStudent: boolean }) {
  const menu =
    f.menuItems.length > 0 ? (
      <ul className="mt-1 flex flex-wrap gap-1.5">
        {f.menuItems.map((item) => (
          <li key={item} className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11.5px] font-semibold text-primary">
            {item}
          </li>
        ))}
      </ul>
    ) : (
      <span className="font-medium text-heading/50">Menu was not recorded for this entry.</span>
    );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={f.status} />
        {f.sample && <SampleTag />}
        {showStudent && editedAfterWarden(f) && (
          <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
            Edited after the last warden action
          </span>
        )}
      </div>
      <StatusStepper status={f.status} />

      {showStudent && (
        <Section title="Student Information">
          <Facts
            rows={[
              ["Student Name", f.student.name],
              ["Register Number", f.student.registerNumber],
              ["Hostel Block", f.student.block],
              ["Room Number", f.student.room],
            ]}
          />
        </Section>
      )}

      <Section title="Meal Information">
        <Facts
          rows={[
            ["Meal", mealLabel(f.meal)],
            ["Date", formatDay(f.date)],
            ["Meal Timing", `${formatTime(f.mealStart)} - ${formatTime(f.mealEnd)}`],
            ["Feedback ID", f.id],
            ["Menu Items", menu, true],
          ]}
        />
      </Section>

      <Section title="Ratings">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/[0.06] px-3 py-2.5">
          <span className="text-[12.5px] font-semibold text-heading">{RATING_LABEL.overall}</span>
          <RatingStars value={f.ratings.overall} size="md" showValue />
        </div>
        <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {DETAIL_KEYS.map((key) => (
            <li key={key} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2">
              <span className="text-[12px] font-medium text-heading/65">{RATING_LABEL[key]}</span>
              <RatingStars value={f.ratings[key]} showValue />
            </li>
          ))}
        </ul>
      </Section>

      <Section title={showStudent ? "Student Comment" : "Your Comment"}>
        <div className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2.5">
          {f.comment ? (
            <p className="whitespace-pre-line break-words text-[12.5px] font-medium text-heading/75">{f.comment}</p>
          ) : (
            <p className="text-[12.5px] font-medium text-heading/45">No comment was provided.</p>
          )}
        </div>
      </Section>

      <Section title="Feedback Information">
        <Facts
          rows={[
            ["Submitted", formatDateTime(f.createdAt)],
            ["Last Updated", formatDateTime(f.updatedAt)],
            ...(f.reviewedAt && f.reviewedBy
              ? ([["Reviewed", `${formatDateTime(f.reviewedAt)} by ${f.reviewedBy.name} (${f.reviewedBy.block})`, true]] as [string, ReactNode, boolean][])
              : []),
          ]}
        />
      </Section>

      <Section title="Warden Response">
        {f.response ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 px-3 py-2.5">
            <p className="whitespace-pre-line break-words text-[12.5px] font-medium text-heading/80">{f.response.text}</p>
            <p className="mt-1.5 text-[11.5px] font-medium text-heading/50">
              {f.response.by.name} ({f.response.by.block}), {formatDateTime(f.response.at)}
            </p>
          </div>
        ) : (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white/60 px-3 py-2.5 text-[12.5px] font-medium text-heading/50">
            No response yet.
          </p>
        )}
      </Section>
    </div>
  );
}
