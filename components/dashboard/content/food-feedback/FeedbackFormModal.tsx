"use client";

// Student dialog: submit feedback for a meal, or edit today's feedback. Ratings are validated here
// and again in the store; the submit button is locked while saving so a double click cannot submit twice.
import { useRef, useState, type FormEvent } from "react";
import { MessageSquareText } from "lucide-react";

import { FIELD, GLASS, PRIMARY, StarRating } from "@/components/dashboard/content/food-feedback/FeedbackParts";
import { RoomModal as Modal } from "@/components/dashboard/content/super-admin/rooms/RoomModal";
import {
  COMMENT_MAX,
  DETAIL_KEYS,
  RATING_LABEL,
  formatDay,
  mealLabel,
  validateRatings,
  type FoodFeedback,
  type RatingKey,
  type Ratings,
} from "@/lib/food-feedback";
import { formatTime, type MealId } from "@/lib/food-menu";

const EMPTY: Ratings = { overall: 0, taste: 0, quality: 0, quantity: 0, hygiene: 0 };

interface Props {
  meal: MealId;
  date: string;
  timing: { start: string; end: string };
  /** Present when editing today's feedback. */
  existing?: FoodFeedback;
  onClose: () => void;
  /** Resolves to an error message, or null once saved (the parent then closes the dialog). */
  onSubmit: (ratings: Ratings, comment: string) => Promise<string | null>;
}

export function FeedbackFormModal({ meal, date, timing, existing, onClose, onSubmit }: Props) {
  const [ratings, setRatings] = useState<Ratings>(existing?.ratings ?? EMPTY);
  const [comment, setComment] = useState(existing?.comment ?? "");
  const [attempted, setAttempted] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);

  const errors = validateRatings(ratings);
  const visible = attempted ? errors : {};
  const missing = Object.keys(visible).length;

  const rate = (key: RatingKey) => (value: number) => {
    setRatings((current) => ({ ...current, [key]: value }));
    setFailure(null);
  };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (locked.current) return;
    setAttempted(true);
    if (Object.keys(errors).length > 0) return;

    locked.current = true;
    setBusy(true);
    const error = await onSubmit(ratings, comment);
    if (error) {
      setFailure(error);
      locked.current = false;
      setBusy(false);
    }
  }

  const rating = (key: RatingKey, size: "md" | "lg") => (
    <div className="flex flex-col gap-0.5">
      <span id={`rating-label-${key}`} className="text-[12px] font-semibold text-heading/90">
        {RATING_LABEL[key]}
        <span className="text-red-500" aria-hidden>
          {" "}
          *
        </span>
      </span>
      <StarRating
        value={ratings[key]}
        onChange={rate(key)}
        label={RATING_LABEL[key]}
        size={size}
        invalid={!!visible[key]}
        errorId={`rating-error-${key}`}
      />
      {visible[key] && (
        <span id={`rating-error-${key}`} role="alert" className="text-[11px] font-medium text-red-500">
          {visible[key]}
        </span>
      )}
    </div>
  );

  return (
    <Modal
      title={existing ? "Edit Feedback" : "Submit Feedback"}
      description={`${mealLabel(meal)}, ${formatDay(date)}`}
      icon={<MessageSquareText className="h-[18px] w-[18px]" />}
      onClose={onClose}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <dl className="grid grid-cols-3 gap-2">
          {[
            ["Meal", mealLabel(meal)],
            ["Date", formatDay(date)],
            ["Timing", `${formatTime(timing.start)} - ${formatTime(timing.end)}`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-slate-200/80 bg-white/80 px-2.5 py-2">
              <dt className="text-[11px] font-medium text-heading/45">{label}</dt>
              <dd className="mt-0.5 break-words text-[12px] font-semibold text-heading">{value}</dd>
            </div>
          ))}
        </dl>

        {missing > 0 && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50/90 px-3 py-2 text-[12px] font-semibold text-red-600">
            {missing === 1 ? "One rating is missing." : `${missing} ratings are missing.`} Every rating is required.
          </p>
        )}

        <div className="rounded-xl border border-primary/25 bg-primary/[0.06] px-3 py-2.5">{rating("overall", "lg")}</div>

        <div className="grid grid-cols-1 gap-x-3 gap-y-3 min-[420px]:grid-cols-2">{DETAIL_KEYS.map((key) => <div key={key}>{rating(key, "md")}</div>)}</div>

        <label className="flex flex-col gap-1 text-[12px] font-semibold text-heading/90">
          Comments (optional)
          <textarea
            rows={3}
            maxLength={COMMENT_MAX}
            value={comment}
            onChange={(e) => {
              setComment(e.target.value);
              setFailure(null);
            }}
            placeholder="Describe your experience or suggest an improvement."
            className={FIELD}
          />
          <span className="self-end text-[11px] font-medium text-heading/45">
            {comment.length}/{COMMENT_MAX}
          </span>
        </label>

        {failure && (
          <p role="alert" className="text-[12px] font-medium text-red-500">
            {failure}
          </p>
        )}

        <div className="flex gap-2.5">
          <button type="button" onClick={onClose} className={`${GLASS} flex-1`}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={`${PRIMARY} flex-1 disabled:opacity-60`}>
            {busy ? "Submitting..." : existing ? "Update Feedback" : "Submit Feedback"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
