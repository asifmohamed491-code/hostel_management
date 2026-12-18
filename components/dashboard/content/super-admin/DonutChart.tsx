// DonutChart.tsx
//
// Shared two-segment donut ring for the Super Admin dashboard's
// "Student Overview" and "Hostel Occupancy" cards — same GSAP
// scroll-triggered entrance pattern as RadialProgress.tsx /
// AttendanceRingChart.tsx (fade + scale in, center value counts up),
// generalized to render two stacked SVG arcs instead of one.
"use client";


export interface DonutSegment {
  value: number;
  color: string;
}

interface DonutChartProps {
  segments: DonutSegment[];
  size?: number;
  strokeWidth?: number;
  centerValue: string;
  centerLabel: string;
}

export function DonutChart({
  segments,
  size = 168,
  strokeWidth = 16,
  centerValue,
  centerLabel,
}: DonutChartProps) {
  const total = segments.reduce((sum, seg) => sum + seg.value, 0) || 1;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  let cumulativeOffset = 0;
  const arcs = segments.map((seg) => {
    const length = (seg.value / total) * circumference;
    const arc = { ...seg, length, offset: -cumulativeOffset };
    cumulativeOffset += length;
    return arc;
  });

  return (
    <div className="flex flex-col items-center">
      <div
        className="relative flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="rgba(110,66,245,0.08)"
            strokeWidth={strokeWidth}
          />
          {arcs.map((arc, i) => (
            <circle
              key={i}
              data-donut
              cx={center}
              cy={center}
              r={radius}
              fill="none"
              stroke={arc.color}
              strokeWidth={strokeWidth}
              strokeLinecap="butt"
              strokeDasharray={`${arc.length} ${circumference - arc.length}`}
              strokeDashoffset={arc.offset}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span data-count className="text-[26px] font-bold leading-tight text-heading">
            {centerValue}
          </span>
          <span className="mt-0.5 text-[11.5px] font-semibold text-heading/50">{centerLabel}</span>
        </div>
      </div>
    </div>
  );
}
