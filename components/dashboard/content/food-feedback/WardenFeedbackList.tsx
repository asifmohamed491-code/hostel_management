"use client";

// Table (xl and up) and cards (below) for the Warden's global feedback list.
import { Eye } from "lucide-react";

import { GLASS, RatingStars, SampleTag, StatusBadge } from "@/components/dashboard/content/food-feedback/FeedbackParts";
import { cn } from "@/lib/cn";
import { formatDay, mealLabel, type FoodFeedback } from "@/lib/food-feedback";

const CELL = "sa-student-action-btn border-y border-slate-200/80 bg-white/80 px-3 py-3 text-[12.5px] font-medium text-heading/75 group-hover:bg-white";
const HEADS = ["Feedback ID", "Student Name", "Register Number", "Hostel Block", "Room Number", "Meal", "Feedback Date", "Overall Rating", "Feedback Status"];

export function WardenFeedbackList({ entries, onView }: { entries: FoodFeedback[]; onView: (id: string) => void }) {
  return (
    <>
      <div className="oasys-scrollbar hidden overflow-x-auto xl:block">
        <table className="w-full min-w-[1080px] border-separate border-spacing-y-2 text-left">
          <thead>
            <tr className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">
              {HEADS.map((h) => (
                <th key={h} scope="col" className="px-3 pb-1">
                  {h}
                </th>
              ))}
              <th scope="col" className="px-3 pb-1 text-right">
                Action
              </th>
            </tr>
          </thead>
          <tbody data-rows>
            {entries.map((f) => (
              <tr key={f.id} className="group">
                <td className={cn(CELL, "rounded-l-2xl border-l")}>
                  <span className="block font-semibold text-primary">{f.id}</span>
                  {f.sample && <SampleTag />}
                </td>
                <td className={cn(CELL, "font-semibold text-heading")}>{f.student.name}</td>
                <td className={cn(CELL, "whitespace-nowrap")}>{f.student.registerNumber}</td>
                <td className={cn(CELL, "whitespace-nowrap")}>{f.student.block}</td>
                <td className={cn(CELL, "whitespace-nowrap")}>{f.student.room}</td>
                <td className={cn(CELL, "font-semibold text-heading")}>{mealLabel(f.meal)}</td>
                <td className={cn(CELL, "whitespace-nowrap")}>{formatDay(f.date)}</td>
                <td className={CELL}>
                  <RatingStars value={f.ratings.overall} />
                </td>
                <td className={CELL}>
                  <StatusBadge status={f.status} />
                </td>
                <td className={cn(CELL, "rounded-r-2xl border-r text-right")}>
                  <button type="button" className={GLASS} onClick={() => onView(f.id)} aria-label={`View feedback ${f.id}`}>
                    <Eye className="h-3.5 w-3.5" aria-hidden />
                    View
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul data-rows className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:hidden">
        {entries.map((f) => (
          <li
            key={f.id}
            className={cn(
              "sa-student-action-btn flex flex-col gap-2 rounded-2xl border bg-white/80 p-3.5 backdrop-blur-md",
              f.ratings.overall <= 2 ? "border-red-300" : "border-slate-200/80"
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className="text-[12px] font-semibold text-primary">{f.id}</span>
                {f.sample && <SampleTag />}
              </span>
              <StatusBadge status={f.status} />
            </div>
            <p className="break-words text-[14px] font-semibold text-heading">{f.student.name}</p>
            <p className="text-[12px] font-medium text-heading/60">
              {f.student.registerNumber}, {f.student.block}, {f.student.room}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-heading/70">
                {mealLabel(f.meal)}, {formatDay(f.date)}
              </span>
              <RatingStars value={f.ratings.overall} />
            </div>
            <div className="flex justify-end">
              <button type="button" className={GLASS} onClick={() => onView(f.id)} aria-label={`View feedback ${f.id}`}>
                <Eye className="h-3.5 w-3.5" aria-hidden />
                View
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
