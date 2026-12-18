// AuthLayout.tsx
"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { BuildingSection } from "@/components/BuildingSection";
import { useEntranceTimeline } from "@/hooks/useEntranceTimeline";
import { cn } from "@/lib/cn";
import type { AuthIllustrationSide } from "@/types/auth";

interface AuthLayoutProps extends AuthIllustrationSide {
  children: ReactNode;
}

export function AuthLayout({ cardSide, children }: AuthLayoutProps) {
  const timelineRef = useEntranceTimeline<HTMLDivElement>();

  return (
    <main
      ref={timelineRef}
      className="viewport-fix relative flex w-screen bg-lavender lg:flex-row"
    >
      <div
        className={cn(
          "relative hidden h-full w-1/2 lg:block",
          cardSide === "left" ? "order-2" : "order-1"
        )}
      >
        <BuildingSection />
      </div>

      {/* The pane holds the background; only the inner layer scrolls, so on
          phones a long form scrolls over a background that always fills the
          screen (it used to stop after the first screen height). */}
      <div
        className={cn(
          "relative h-full w-full overflow-hidden lg:w-1/2",
          cardSide === "left" ? "order-1" : "order-2"
        )}
      >
        {/* Layer 0 — background image, always the floor */}
        <Image
          src="/assets/images/page-background.png"
          alt=""
          fill
          priority
          sizes="50vw"
          aria-hidden
          className="absolute inset-0 z-0 object-cover object-center"
        />

        {/* Layer 1 — subtle tint only, never opaque, keeps contrast without hiding the image */}
        <div className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-b from-black/5 via-transparent to-black/15" />

        {/* Layer 2 — content, always on top. my-auto centres it while it
            fits and lets it start at the top when taller than the screen,
            so the logo is never cut off above the scroll area. */}
        <div className="no-scrollbar absolute inset-0 z-10 flex flex-col overflow-y-auto overscroll-contain px-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(2rem,env(safe-area-inset-top))] sm:px-10 sm:py-10">
          <div className="relative my-auto flex w-full flex-col items-center justify-center gap-6">
            {/* Mobile-only branding section — logo, wave, and glow.
                Hidden at lg and up, where BuildingSection already owns
                the brand mark. Desktop layout/DOM footprint is untouched. */}
            <div className="relative flex w-full flex-col items-center justify-center lg:hidden">
              {/* Soft premium glow behind the mark — layered CSS radial
                  gradients only, no image, blends into the page bg. */}
              <div
                aria-hidden
                className="brand-glow pointer-events-none absolute left-1/2 top-1/2 -z-10 h-[220px] w-[220px] -translate-x-1/2 -translate-y-1/2 rounded-full"
              />
  
              {/* Logo mark */}
              <Image
                src="/assets/logo/oasys-logo-vertical.svg"
                alt="OASYS"
                width={150}
                height={150}
                priority
                data-entrance="logo"
                className="relative z-10"
              />
            </div>
  
            <div className="flex w-full justify-center">{children}</div>
          </div>
        </div>
      </div>
    </main>
  );
}