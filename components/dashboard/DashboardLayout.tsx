// DashboardLayout.tsx
import type { ReactNode } from "react";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { Topbar } from "@/components/dashboard/Topbar";
import { MobileNavProvider } from "@/components/dashboard/MobileNavContext";
import { MobileSidebarDrawer } from "@/components/dashboard/MobileSidebarDrawer";

export function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <MobileNavProvider>
      <div className="relative h-screen w-full overflow-hidden">
        {/* Layer 0 — fixed background, covers the full viewport, never
            scrolls, and always sits behind every dashboard component.
            Uses the uploaded dash-bg.svg (same gradient tokens as the
            rest of the liquid-glass design system). */}
        <div
          aria-hidden
          className="fixed inset-0 -z-10 h-screen w-screen bg-cover bg-center bg-no-repeat"
          style={{ backgroundImage: "url(/assets/dashboard/dash-bg.svg)" }}
        />

        {/* Sidebar is `position: fixed` (see Sidebar.tsx) — pinned to
            the viewport directly, completely independent of the
            content column below, so it can never start misaligned,
            get pushed around, or be overlapped by dashboard content.
            `lg:pl-[260px]` on the content column reserves exactly the
            sidebar's own width, only at the breakpoint the sidebar is
            actually visible (`lg:flex`) — at smaller widths the
            sidebar renders nothing, so no offset is needed there
            either. */}
        <Sidebar />

        <div className="relative z-10 flex h-full w-full flex-col overflow-hidden lg:pl-[260px]">
          <Topbar />
          {/* The Topbar floats over this column (absolute), so pages scroll
              under its glass; `pt-16 sm:pt-20` keeps the first content clear
              of it at the top.

              Navigation on mobile is the Sidebar drawer only (no bottom bar);
              the bottom padding keeps clear of the phone's home indicator.
              `overscroll-contain` keeps this the ONLY scroll container
              on the page — the outer wrapper above is a strict
              `h-screen overflow-hidden`, so there's no page-level
              scroll left to double up with this one, and the fixed
              Sidebar (which scrolls independently, see Sidebar.tsx)
              can never be nudged by scrolling here.

              `id="dashboard-scroll-container"` — this is the ONE
              element that actually scrolls on every dashboard page
              (the outer wrapper above is `overflow-hidden`, so
              `window`/`document` never scroll at all). GSAP's
              ScrollTrigger defaults to using `window` as its scroller,
              so dashboard components explicitly bind their triggers to
              this element. Keep this id in sync if this element is ever
              restructured. */}
          <main
            id="dashboard-scroll-container"
            className="no-scrollbar flex-1 overflow-y-auto overscroll-contain px-3.5 pt-16 sm:px-6 sm:pt-20 pb-[max(2rem,env(safe-area-inset-bottom))] lg:px-8"
          >
            {children}
          </main>
        </div>

        {/* Mobile only (<lg): slide-in drawer, reusing the same Sidebar
            nav content as the desktop rail. This is the only mobile nav. */}
        <MobileSidebarDrawer />
      </div>
    </MobileNavProvider>
  );
}