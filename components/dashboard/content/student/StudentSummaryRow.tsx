"use client";

// StudentSummaryRow.tsx

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Circle, Clock } from "lucide-react";
import {
  gsap,
  useGSAP,
  prefersReducedMotion,
} from "@/lib/gsap-plugins";

import { DashboardCard } from "@/components/dashboard/content/DashboardCard";
import { RadialProgress } from "@/components/dashboard/content/RadialProgress";

import {
} from "@/lib/student-dashboard-mock";
import { useStudentDashboard } from "@/hooks/useStudentDashboard";
import { useFoodMenu } from "@/hooks/useFoodMenu";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useMaintenance } from "@/hooks/useMaintenance";
import { MEALS, formatTime, itemsFor, todayKey } from "@/lib/food-menu";

/* -------------------------------------------------------------------------- */
/* My Room                                                                    */
/* -------------------------------------------------------------------------- */

function MyRoomCard() {
  const { room } = useStudentDashboard();
  const cardRef = useRef<HTMLElement>(null);

  return (
    <DashboardCard
      ref={cardRef}
      title="My Room"
      className="sa-dashboard-card sa-dashboard-card--violet flex h-full flex-col"
      bodyClassName="flex flex-1 items-center justify-between gap-4 px-[19px] pb-5 pt-3"
    >
      <dl className="flex flex-col justify-center gap-4 py-0.5">
        <div>
          <dt className="text-[12px] font-medium text-heading/50">
            Block
          </dt>
          <dd className="text-[17px] font-bold text-heading">
            {room.block}
          </dd>
        </div>

        <div>
          <dt className="text-[12px] font-medium text-heading/50">
            Room
          </dt>
          <dd className="text-[17px] font-bold text-heading">
            {room.roomNumber}
          </dd>
        </div>
      </dl>

      <svg
        viewBox="0 0 96 96"
        className="h-[84px] w-[84px] shrink-0 xl:h-[96px] xl:w-[96px]"
        aria-hidden="true"
      >
        <rect
          x="6"
          y="30"
          width="84"
          height="56"
          rx="8"
          fill="#EDE6FD"
        />
        <rect
          x="6"
          y="30"
          width="84"
          height="10"
          rx="4"
          fill="#D9CCFA"
        />
        <rect
          x="16"
          y="46"
          width="30"
          height="30"
          rx="4"
          fill="#FFFFFF"
          stroke="#C9B8F5"
          strokeWidth="1.5"
        />
        <rect
          x="16"
          y="46"
          width="30"
          height="8"
          rx="3"
          fill="#B79CF0"
        />
        <circle
          cx="24"
          cy="42"
          r="3.5"
          fill="#8B5CF6"
        />
        <rect
          x="54"
          y="52"
          width="26"
          height="24"
          rx="3"
          fill="#FFFFFF"
          stroke="#C9B8F5"
          strokeWidth="1.5"
        />
        <rect
          x="58"
          y="56"
          width="18"
          height="4"
          rx="1.5"
          fill="#D9CCFA"
        />
        <rect
          x="58"
          y="63"
          width="12"
          height="4"
          rx="1.5"
          fill="#D9CCFA"
        />
        <rect
          x="42"
          y="10"
          width="14"
          height="18"
          rx="2"
          fill="#C9B8F5"
          opacity="0.6"
        />
      </svg>
    </DashboardCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Attendance                                                                 */
/* -------------------------------------------------------------------------- */

function AttendanceCard() {
  const { attendance } = useStudentDashboard();

  return (
    <DashboardCard
      title="Attendance"
      className="sa-dashboard-card sa-dashboard-card--pearl flex h-full flex-col"
      bodyClassName="sa-chart-body flex flex-1 flex-col items-center justify-center gap-3 px-[19px] pb-5 pt-2"
    >
      <RadialProgress
        value={attendance.percentage}
        size={110}
        strokeWidth={10}
        valueClassName="text-[22px] font-bold text-heading"
      />

      <p className="text-center text-[12.5px] font-semibold text-heading/70">
        <span>Present: </span>
        <span className="text-heading">{attendance.present}</span>
        <span>{" | "}</span>
        <span>Absent: </span>
        <span className="text-heading">{attendance.absent}</span>
      </p>
    </DashboardCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Today's Food                                                               */
/* -------------------------------------------------------------------------- */

const FOOD_STATUS_ICON: Record<
  "done" | "current" | "upcoming",
  typeof CheckCircle2
> = {
  done: CheckCircle2,
  current: Clock,
  upcoming: Circle,
};

function TodaysFoodCard() {
  const cardRef = useRef<HTMLElement>(null);

  // The same global menu as the Food Menu page; status follows India time.
  const today = todayKey();
  const { data, ready, error, reload } = useFoodMenu(today, today);
  const now = new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const todaysItems = data && ready ? itemsFor(data.items, today) : [];
  const meals =
    todaysItems.length === 0
      ? []
      : MEALS.map(({ id, label }) => {
          const items = itemsFor(todaysItems, today, id);
          const slot = items[0] ?? data?.overrides.find((o) => o.date === today && o.meal === id);
          const usual = MEALS.find((m) => m.id === id)!;
          const start = slot?.startTime ?? usual.start;
          const end = slot?.endTime ?? usual.end;
          const status = now > end ? "done" : now >= start ? "current" : "upcoming";
          return {
            id,
            meal: label,
            menu: items.map((i) => i.name).join(", ") || "Not available",
            time: slot ? `${formatTime(start)} - ${formatTime(end)}` : "Not scheduled",
            status: status as "done" | "current" | "upcoming",
          };
        });

  useGSAP(
    () => {
      const card = cardRef.current;

      if (!card) {
        return;
      }

      const foodItems =
        card.querySelectorAll<HTMLElement>(".food-item");

      if (foodItems.length === 0) {
        return;
      }

      if (prefersReducedMotion()) {
        gsap.set(foodItems, {
          opacity: 1,
          x: 0,
          scale: 1,
        });

        return;
      }

      const scrollerEl =
        document.getElementById("dashboard-scroll-container") || undefined;

      gsap.fromTo(
        foodItems,
        {
          opacity: 0,
          x: -25,
          scale: 0.95,
        },
        {
          opacity: 1,
          x: 0,
          scale: 1,
          duration: 0.5,
          stagger: 0.1,
          ease: "power2.out",
          scrollTrigger: {
            trigger: card,
            scroller: scrollerEl,
            start: "top 90%",
            once: true,
          },
        }
      );
    },
    {
      scope: cardRef,
      dependencies: [meals.length],
    }
  );

  return (
    <DashboardCard
      ref={cardRef}
      title="Today's Food"
      className="sa-dashboard-card sa-dashboard-card--lilac flex h-full flex-col"
      bodyClassName="flex flex-1 flex-col gap-0 px-[19px] pb-4 pt-2"
    >
      {meals.length === 0 && (
        <p className="py-6 text-center text-[12.5px] font-medium text-heading/50">
          {ready ? "No food menu available for this date." : error ? error : "Loading menu..."}
          {!ready && error && (
            <button type="button" onClick={reload} className="mt-2 block w-full font-semibold text-primary">
              Try again
            </button>
          )}
        </p>
      )}
      {meals.map((item, index) => {
        const Icon = FOOD_STATUS_ICON[item.status];
        const isLast =
          index === meals.length - 1;

        return (
          <div
            key={item.id}
            className="food-item relative flex gap-3 pb-4 last:pb-0"
          >
            <div className="flex flex-col items-center">
              <Icon
                className={
                  "h-4 w-4 shrink-0 " +
                  (item.status === "done"
                    ? "text-emerald-500"
                    : item.status === "current"
                      ? "text-primary"
                      : "text-heading/30")
                }
              />

              {!isLast && (
                <span className="mt-1 w-px flex-1 bg-heading/10" />
              )}
            </div>

            <div className="min-w-0 pb-1">
              <p className="text-[13.5px] font-semibold text-heading">
                {item.meal}: {item.menu}
              </p>

              <p className="text-[11.5px] font-medium text-heading/50">
                {item.time}
              </p>
            </div>
          </div>
        );
      })}
    </DashboardCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Maintenance Requests                                                       */
/* -------------------------------------------------------------------------- */

function MaintenanceRequestsCard() {
  const router = useRouter();
  const cardRef = useRef<HTMLElement>(null);
  const openRef = useRef<HTMLSpanElement>(null);
  const resolvedRef = useRef<HTMLSpanElement>(null);
  const settled = useRef(false);

  // The student's OWN requests from the shared maintenance store.
  const { requests } = useMaintenance();
  const { user } = useCurrentUser();
  const ready = Boolean(requests && user);
  const mine = ready ? requests!.filter((r) => r.createdBy.kind === "student" && r.createdBy.id === user!.id) : [];
  const counts = {
    open: mine.filter((r) => r.status === "submitted" || r.status === "in_progress").length,
    resolved: mine.filter((r) => r.status === "resolved").length,
  };

  // After the count-up has finished, later changes are written straight in.
  useEffect(() => {
    if (!ready || !settled.current) return;
    if (openRef.current) openRef.current.textContent = String(counts.open);
    if (resolvedRef.current) resolvedRef.current.textContent = String(counts.resolved);
  }, [ready, counts.open, counts.resolved]);

  useGSAP(
    () => {
      const card = cardRef.current;
      const open = openRef.current;
      const resolved = resolvedRef.current;

      if (!card || !open || !resolved || !ready) {
        return;
      }

      if (prefersReducedMotion()) {
        open.textContent = String(counts.open);
        resolved.textContent = String(counts.resolved);
        settled.current = true;

        return;
      }

      const scrollerEl =
        document.getElementById("dashboard-scroll-container") || undefined;

      const timeline = gsap.timeline({
        scrollTrigger: {
          trigger: card,
          scroller: scrollerEl,
          start: "top 90%",
          once: true,
        },
      });

      const openValue = { value: 0 };
      const resolvedValue = { value: 0 };

      timeline
        .to(
          openValue,
          {
            value: counts.open,
            duration: 0.9,
            ease: "power2.out",
            onUpdate: () => {
              open.textContent = String(
                Math.round(openValue.value)
              );
            },
          },
          0.1
        )
        .to(
          resolvedValue,
          {
            value: counts.resolved,
            onComplete: () => {
              settled.current = true;
            },
            duration: 0.9,
            ease: "power2.out",
            onUpdate: () => {
              resolved.textContent = String(
                Math.round(resolvedValue.value)
              );
            },
          },
          0.2
        );
    },
    {
      scope: cardRef,
      dependencies: [ready],
    }
  );

  return (
    <DashboardCard
      ref={cardRef}
      title="Maintenance Requests"
      className="sa-dashboard-card sa-dashboard-card--mist flex h-full flex-col"
      bodyClassName="flex flex-1 flex-col justify-between gap-4 px-[19px] pb-5 pt-3"
    >
      <Link href="/dashboard/student/maintenance" aria-label="View my maintenance requests" className="block">
      <dl className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <dt className="text-[13px] font-medium text-heading/60">
            Open
          </dt>

          <dd className="text-[17px] font-bold text-heading">
            <span ref={openRef}>
              {ready ? counts.open : "-"}
            </span>
          </dd>
        </div>

        <div className="flex items-center justify-between">
          <dt className="text-[13px] font-medium text-heading/60">
            Resolved
          </dt>

          <dd className="text-[17px] font-bold text-heading">
            <span ref={resolvedRef}>
              {ready ? counts.resolved : "-"}
            </span>
          </dd>
        </div>
      </dl>
      </Link>

      <button
        type="button"
        onClick={() => router.push("/dashboard/student/maintenance?new=1")}
        className="w-full rounded-2xl bg-gradient-to-r from-indigo-700 to-primary-light py-2.5 text-[13px] font-semibold text-white shadow-[0_8px_20px_rgba(110,66,245,0.22)] transition-opacity hover:opacity-90"
      >
        New Request
      </button>
    </DashboardCard>
  );
}

/* -------------------------------------------------------------------------- */
/* Summary Row                                                                */
/* -------------------------------------------------------------------------- */

export function StudentSummaryRow() {
  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4 xl:gap-4.5">
      <MyRoomCard />
      <AttendanceCard />
      <TodaysFoodCard />
      <MaintenanceRequestsCard />
    </div>
  );
}
