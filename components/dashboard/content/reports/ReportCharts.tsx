"use client";

// Small dependency-free charts (the project has no chart library). Each takes the
// same numbers the tables and cards show, and exposes them as text for screen readers.
import { cn } from "@/lib/cn";

export interface Datum {
  label: string;
  value: number;
  /** Shown after the value, e.g. "53.3%". */
  note?: string;
}

/** Horizontal bars. `max` fixes the scale (e.g. 100 for percentages). */
export function BarChart({ data, max, label }: { data: Datum[]; max?: number; label: string }) {
  const top = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <ul aria-label={label} className="flex flex-col gap-2.5">
      {data.map((d) => (
        <li key={d.label} className="grid grid-cols-[minmax(84px,34%)_1fr_auto] items-center gap-2 text-[12px]">
          <span className="truncate font-medium text-heading/70" title={d.label}>
            {d.label}
          </span>
          <span className="h-3 overflow-hidden rounded-full bg-primary/10">
            <span data-bar className="block h-full rounded-full bg-primary" style={{ width: `${Math.min(100, (d.value / top) * 100)}%` }} />
          </span>
          <span className="min-w-[64px] text-right font-semibold tabular-nums text-heading">{d.note ?? d.value}</span>
        </li>
      ))}
    </ul>
  );
}

export interface Slice {
  label: string;
  value: number;
  /** Tailwind stroke class, e.g. "stroke-primary". */
  tone: string;
  dot: string;
}

const RADIUS = 40;
const CIRC = 2 * Math.PI * RADIUS;

export function DonutChart({ slices, centre, caption, label }: { slices: Slice[]; centre: string; caption: string; label: string }) {
  const total = slices.reduce((n, s) => n + s.value, 0);
  let offset = 0;
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row sm:gap-5">
      <figure aria-label={label} className="relative h-[140px] w-[140px] shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label={`${label}: ${slices.map((s) => `${s.label} ${s.value}`).join(", ")}`}>
          <circle cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="14" className="stroke-slate-200/70" />
          {total > 0 &&
            slices
              .filter((s) => s.value > 0)
              .map((s) => {
                const length = (s.value / total) * CIRC;
                const node = (
                  <circle key={s.label} data-donut cx="50" cy="50" r={RADIUS} fill="none" strokeWidth="14" className={s.tone} strokeDasharray={`${length} ${CIRC - length}`} strokeDashoffset={-offset}>
                    <title>{`${s.label}: ${s.value}`}</title>
                  </circle>
                );
                offset += length;
                return node;
              })}
        </svg>
        <figcaption className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[20px] font-bold leading-tight text-heading">{total > 0 ? centre : "No data"}</span>
          {total > 0 && <span className="text-[10.5px] font-medium text-heading/50">{caption}</span>}
        </figcaption>
      </figure>
      <ul className="flex w-full flex-col gap-1.5 text-[12px]">
        {slices.map((s) => (
          <li key={s.label} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 font-medium text-heading/70">
              <span className={cn("h-2.5 w-2.5 rounded-full", s.dot)} aria-hidden />
              {s.label}
            </span>
            <span className="font-semibold tabular-nums text-heading">
              {s.value}
              {total > 0 && <span className="ml-1 font-medium text-heading/45">({Math.round((s.value / total) * 100)}%)</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Line and area chart of counts per month. */
export function TrendChart({ data, label }: { data: Datum[]; label: string }) {
  const W = 320;
  const H = 140;
  const pad = { l: 26, r: 10, t: 12, b: 24 };
  const top = Math.max(1, ...data.map((d) => d.value));
  const x = (i: number) => pad.l + (data.length === 1 ? (W - pad.l - pad.r) / 2 : (i / (data.length - 1)) * (W - pad.l - pad.r));
  const y = (v: number) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const line = data.map((d, i) => `${i === 0 ? "M" : "L"}${x(i)},${y(d.value)}`).join(" ");
  const area = `${line} L${x(data.length - 1)},${H - pad.b} L${x(0)},${H - pad.b} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`${label}: ${data.map((d) => `${d.label} ${d.value}`).join(", ")}`}>
      {[0, 0.5, 1].map((f) => (
        <g key={f}>
          <line x1={pad.l} x2={W - pad.r} y1={y(top * f)} y2={y(top * f)} className="stroke-slate-200" strokeWidth="1" />
          <text x={pad.l - 4} y={y(top * f) + 3} textAnchor="end" className="fill-heading/50 text-[8px]">
            {Math.round(top * f)}
          </text>
        </g>
      ))}
      <path data-fade d={area} className="fill-primary/15" />
      <path data-draw d={line} fill="none" className="stroke-primary" strokeWidth="2" strokeLinejoin="round" />
      {data.map((d, i) => (
        <g key={d.label} data-fade>
          <circle cx={x(i)} cy={y(d.value)} r="3.2" className="fill-primary">
            <title>{`${d.label}: ${d.value}`}</title>
          </circle>
          <text x={x(i)} y={H - 8} textAnchor="middle" className="fill-heading/60 text-[8px]">
            {d.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
