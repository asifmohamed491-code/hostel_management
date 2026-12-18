"use client";

// Student view: rate today's meals, edit today's feedback, and follow only their OWN feedback and
// the Warden's responses. Data comes from the shared preview store (lib/food-feedback-store.ts);
// menus come from the existing Food Menu API through useFoodMenu.
import { useCallback, useMemo, useState } from "react";
import { Coffee, Eye, History, MessageSquareText, Moon, Pencil, Send, UtensilsCrossed } from "lucide-react";

import { DashboardReveal } from "@/components/dashboard/motion/DashboardMotion";
import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { FeedbackDetails } from "@/components/dashboard/content/food-feedback/FeedbackDetails";
import { FeedbackFormModal } from "@/components/dashboard/content/food-feedback/FeedbackFormModal";
import {
  CardStatusBadge,
  FeedbackSkeleton,
  GLASS,
  IdentityProblem,
  PRIMARY,
  PageHeader,
  PreviewNotice,
  RatingStars,
  SampleTag,
  StatusBadge,
} from "@/components/dashboard/content/food-feedback/FeedbackParts";
import { MenuError } from "@/components/dashboard/content/food-menu/MenuParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import {
  WardenReportToast as Toast,
  type ToastMessage,
} from "@/components/dashboard/content/super-admin/warden-report/WardenReportToast";
import { useStudentIdentity } from "@/hooks/useFeedbackIdentity";
import { useFoodFeedback } from "@/hooks/useFoodFeedback";
import { useFoodMenu } from "@/hooks/useFoodMenu";
import { cn } from "@/lib/cn";
import {
  cardStatusOf,
  formatClock,
  formatDateTime,
  formatDay,
  isEditable,
  mealLabel,
  mealMeta,
  sortFeedback,
  type FoodFeedback,
  type Ratings,
} from "@/lib/food-feedback";
import { MEALS, formatTime, itemsFor, todayKey, type MealId } from "@/lib/food-menu";

const ICONS = { breakfast: Coffee, lunch: UtensilsCrossed, dinner: Moon } as const;
const CELL = "sa-student-action-btn border-y border-slate-200/80 bg-white/80 px-3 py-3 text-[12.5px] font-medium text-heading/75 group-hover:bg-white";

type Dialog = { type: "form"; meal: MealId } | { type: "view"; id: string } | null;

export function StudentFoodFeedback() {
  const today = todayKey();
  const { identity, loading, switcher } = useStudentIdentity();
  const { ready, entries, actions } = useFoodFeedback();
  const { data, ready: menuReady, error: menuError, reload } = useFoodMenu(today, today);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const dismiss = useCallback(() => setToast(null), []);
  const notify = (type: "success" | "error", message: string) => setToast({ id: Date.now(), type, message });

  // A Student only ever gets their own entries; everything below is built from this list.
  const mine = useMemo(
    () => (identity ? sortFeedback(entries.filter((e) => e.student.key === identity.key)) : []),
    [entries, identity]
  );

  const shell = (children: React.ReactNode) => <div className="flex w-full flex-col gap-4 pt-4 xl:pt-5">{children}</div>;
  if (!ready || loading) return shell(<FeedbackSkeleton />);
  if (!identity) return shell(<IdentityProblem role="student" />);

  const menuLoaded = menuReady && !!data;

  function mealInfo(id: MealId) {
    const items = data ? itemsFor(data.items, today, id) : [];
    const special = data?.overrides.find((o) => o.date === today && o.meal === id);
    const usual = mealMeta(id);
    const set = items[0] ?? special;
    return {
      names: items.map((i) => i.name),
      special: !!special,
      timing: { start: set?.startTime ?? usual.start, end: set?.endTime ?? usual.end },
    };
  }

  async function save(meal: MealId, ratings: Ratings, comment: string): Promise<string | null> {
    if (!identity) return "Your account could not be identified.";
    const info = mealInfo(meal);
    const result = actions.submit({
      student: identity,
      meal,
      date: today,
      ratings,
      comment,
      mealStart: info.timing.start,
      mealEnd: info.timing.end,
      menuItems: info.names,
    });
    if (!result.ok) return result.error;
    setDialog(null);
    notify(
      "success",
      result.value.mode === "created"
        ? `Feedback submitted for ${mealLabel(meal)}.`
        : `Your ${mealLabel(meal)} feedback was updated.`
    );
    return null;
  }

  const viewing = dialog?.type === "view" ? mine.find((e) => e.id === dialog.id) : undefined;
  const formMeal = dialog?.type === "form" ? dialog.meal : null;

  return (
    <DashboardReveal className="flex w-full flex-col gap-4 pt-4 xl:pt-5">
      <PageHeader home="/dashboard/student" subtitle="Rate your hostel meals and see what the warden says." date={today} />
      <PreviewNotice
        switcher={switcher}
        onReset={() => {
          actions.reset();
          setDialog(null);
          notify("success", "Preview data was reset to the sample entries.");
        }}
      />
      {menuError && <MenuError message={menuError} onRetry={reload} />}

      <h2 className="text-[16px] font-semibold text-heading">Today&apos;s Meals</h2>
      <div data-reveal-group className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-3">
        {MEALS.map(({ id, label }) => {
          const Icon = ICONS[id];
          const info = mealInfo(id);
          const entry = mine.find((e) => e.date === today && e.meal === id);
          return (
            <DashboardCard
              key={id}
              title={label}
              subtitle={`${formatTime(info.timing.start)} - ${formatTime(info.timing.end)}`}
              icon={<Icon className="h-[18px] w-[18px]" />}
              className="sa-dashboard-card sa-dashboard-card--pearl flex flex-col"
              bodyClassName="flex flex-1 flex-col gap-3 px-[15px] py-4"
            >
              {info.special && (
                <span className="self-start rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">Special menu for today</span>
              )}
              <div aria-label={`${label} menu`} className="flex-1">
                {!menuLoaded && !menuError ? (
                  <div aria-busy="true" aria-label="Loading menu" className="h-20 animate-pulse rounded-xl bg-slate-200/50" />
                ) : !menuLoaded ? (
                  <p className="py-3 text-center text-[12.5px] font-medium text-heading/45">The menu could not be loaded right now.</p>
                ) : info.names.length === 0 ? (
                  <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white/60 px-3 py-5 text-center">
                    <UtensilsCrossed className="h-5 w-5 text-primary" aria-hidden />
                    <p className="text-[12.5px] font-medium text-heading/55">{info.special ? "Not served today." : "No menu has been published for this meal."}</p>
                  </div>
                ) : (
                  <ul data-rows className="flex flex-col gap-1.5">
                    {info.names.map((name) => (
                      <li key={name} className="rounded-xl border border-slate-200/80 bg-white/80 px-3 py-1.5 text-[13px] font-semibold text-heading">
                        {name}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="flex flex-col gap-2.5 border-t border-slate-200/70 pt-3">
                <div className="flex items-center justify-between gap-2">
                  <CardStatusBadge status={cardStatusOf(entry)} />
                  {entry && <span className="text-[11.5px] font-medium text-heading/50">Submitted {formatClock(entry.createdAt)}</span>}
                </div>
                {entry && <RatingStars value={entry.ratings.overall} size="md" showValue />}
                {entry ? (
                  <div className="flex gap-2">
                    <button type="button" className={`${GLASS} flex-1`} onClick={() => setDialog({ type: "view", id: entry.id })} aria-label={`View ${label} feedback`}>
                      <Eye className="h-3.5 w-3.5" aria-hidden />
                      View
                    </button>
                    <button type="button" className={`${PRIMARY} flex-1`} onClick={() => setDialog({ type: "form", meal: id })}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden />
                      Edit Feedback
                    </button>
                  </div>
                ) : (
                  <button type="button" className={PRIMARY} onClick={() => setDialog({ type: "form", meal: id })}>
                    <Send className="h-3.5 w-3.5" aria-hidden />
                    Submit Feedback
                  </button>
                )}
              </div>
            </DashboardCard>
          );
        })}
      </div>

      <DashboardCard
        title="My Feedback History"
        subtitle={`${mine.length} ${mine.length === 1 ? "entry" : "entries"}, only yours`}
        icon={<History className="h-[18px] w-[18px]" />}
        className="sa-dashboard-card sa-dashboard-card--pearl"
        bodyClassName="px-[15px] py-4 sm:px-[19px] sm:py-5"
      >
        {mine.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-10 text-center">
            <MessageSquareText className="h-7 w-7 text-primary" aria-hidden />
            <p className="text-[15px] font-semibold text-heading">You have not submitted any feedback yet.</p>
            <p className="text-[12.5px] font-medium text-heading/50">Use Submit Feedback on a meal above to rate it.</p>
          </div>
        ) : (
          <HistoryList entries={mine} today={today} onView={(id) => setDialog({ type: "view", id })} />
        )}
      </DashboardCard>

      {formMeal && (
        <FeedbackFormModal
          key={formMeal}
          meal={formMeal}
          date={today}
          timing={mealInfo(formMeal).timing}
          existing={mine.find((e) => e.date === today && e.meal === formMeal)}
          onClose={() => setDialog(null)}
          onSubmit={(ratings, comment) => save(formMeal, ratings, comment)}
        />
      )}

      {viewing && (
        <Modal title={`${mealLabel(viewing.meal)} Feedback`} description={viewing.id} icon={<MessageSquareText className="h-[18px] w-[18px]" />} onClose={() => setDialog(null)}>
          <FeedbackDetails entry={viewing} showStudent={false} />
          {!isEditable(viewing, today) && (
            <p className="mt-4 rounded-xl border border-slate-200 bg-slate-100/80 px-3 py-2 text-[12px] font-semibold text-heading/60">
              This feedback is from a previous date, so it is read-only.
            </p>
          )}
          <div className="mt-4 flex gap-2.5">
            <button type="button" data-autofocus className={`${GLASS} flex-1`} onClick={() => setDialog(null)}>
              Close
            </button>
            {isEditable(viewing, today) && (
              <button type="button" className={`${PRIMARY} flex-1`} onClick={() => setDialog({ type: "form", meal: viewing.meal })}>
                Edit Feedback
              </button>
            )}
          </div>
        </Modal>
      )}
      <Toast toast={toast} onDismiss={dismiss} />
    </DashboardReveal>
  );
}

/** Table (xl and up) and cards (below) for the Student's own history. */
function HistoryList({ entries, today, onView }: { entries: FoodFeedback[]; today: string; onView: (id: string) => void }) {
  const heads = ["Feedback ID", "Meal", "Date", "Overall", "My Comment", "Submitted", "Status", "Warden Response"];
  return (
    <div aria-live="polite">
      <div className="oasys-scrollbar hidden overflow-x-auto xl:block">
        <table className="w-full min-w-[1040px] border-separate border-spacing-y-2 text-left">
          <thead>
            <tr className="text-[11px] font-semibold uppercase tracking-wide text-heading/45">
              {heads.map((h) => (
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
                <td className={cn(CELL, "font-semibold text-heading")}>{mealLabel(f.meal)}</td>
                <td className={cn(CELL, "whitespace-nowrap")}>{formatDay(f.date)}</td>
                <td className={CELL}><RatingStars value={f.ratings.overall} /></td>
                <td className={cn(CELL, "max-w-[200px] break-words")}>
                  <span className="line-clamp-2">{f.comment || <span className="text-heading/40">No comment</span>}</span>
                </td>
                <td className={cn(CELL, "whitespace-nowrap")}>
                  {formatDateTime(f.createdAt)}
                  {f.updatedAt !== f.createdAt && <span className="block text-[11px] text-heading/45">Edited {formatClock(f.updatedAt)}</span>}
                </td>
                <td className={CELL}><StatusBadge status={f.status} /></td>
                <td className={cn(CELL, "max-w-[220px] break-words")}>
                  {f.response ? <span className="line-clamp-2 text-emerald-700">{f.response.text}</span> : <span className="text-heading/40">No response yet</span>}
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
          <li key={f.id} className="sa-student-action-btn flex flex-col gap-2 rounded-2xl border border-slate-200/80 bg-white/80 p-3.5 backdrop-blur-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <span className="text-[12px] font-semibold text-primary">{f.id}</span>
                {f.sample && <SampleTag />}
              </span>
              <StatusBadge status={f.status} />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[14px] font-semibold text-heading">
                {mealLabel(f.meal)}, {formatDay(f.date)}
              </p>
              <RatingStars value={f.ratings.overall} />
            </div>
            {f.comment && <p className="line-clamp-2 break-words text-[12.5px] font-medium text-heading/65">{f.comment}</p>}
            {f.response && (
              <p className="line-clamp-2 break-words rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[12px] font-medium text-emerald-800">
                Warden: {f.response.text}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] font-medium text-heading/45">
                Submitted {formatDateTime(f.createdAt)}
                {!isEditable(f, today) && " (read-only)"}
              </span>
              <button type="button" className={GLASS} onClick={() => onView(f.id)} aria-label={`View feedback ${f.id}`}>
                <Eye className="h-3.5 w-3.5" aria-hidden />
                View
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
