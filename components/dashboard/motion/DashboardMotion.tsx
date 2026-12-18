// DashboardMotion.tsx
//
// The single animation system for every dashboard page (Warden, Student, Super Admin).
//
//   <DashboardReveal>  Wraps a page. Nothing animates until `ready` (the page's data
//                      has arrived); pages that render only after their data can
//                      leave it out. Each section then plays once, when it is
//                      scrolled into view. Sections that were already on screen
//                      while loading (a page header, say) are not hidden again:
//                      only their numbers, rows and charts play.
//   <DashboardSwap>    Replays a short transition when its content is replaced
//                      (next page, filter, date), again only once the data is ready.
//
// Markup hooks (inert outside these two components, so shared components that
// carry them look the same as before on the Student and Super Admin pages):
//   data-reveal-group  reveal each child separately instead of as one block
//   data-rows          stagger the children (table rows, list items)
//   data-count         count the first number in the text up from 0
//   data-bar           horizontal bar, grows from the left
//   data-bar-y         vertical bar, rises inside its clipped track
//   data-ring          SVG progress circle using stroke-dashoffset
//   data-donut         SVG donut segments using stroke-dasharray
//   data-draw          SVG line, drawn from start to end
//   data-fade          fades in after the line is drawn
//
// Only opacity and transform are animated on HTML elements, and
// IntersectionObserver is used rather than scroll handlers, to keep scrolling smooth.
"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/cn";
import { getDashboardScrollContainer, gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap-plugins";

/** Most rows animated when a list is replaced; the rest are below the fold. */
const MAX_ROWS = 12;

// CSS transitions on the same properties would fight GSAP on every frame, so they
// are off during a tween and restored with everything else when it ends.
const DURING = { transition: "none", willChange: "transform, opacity" };
const CLEAR = "opacity,transform,transformOrigin,transition,willChange";

/** Where a section starts before it rises into place. */
const SECTION_FROM = { opacity: 0, y: 34, scale: 0.965, transformOrigin: "50% 100%" };

const all = <T extends Element>(root: Element, selector: string) => Array.from(root.querySelectorAll<T>(selector));

function countUp(el: HTMLElement) {
  // Edit React's own text node rather than replacing it, so later data updates still land.
  const node = el.firstChild;
  const final = node?.nodeValue ?? "";
  const match = final.match(/\d+(?:\.(\d+))?/);
  if (!node || !match || Number(match[0]) === 0) return;

  const decimals = match[1]?.length ?? 0;
  const before = final.slice(0, match.index);
  const after = final.slice(match.index! + match[0].length);
  const state = { n: 0 };
  let written = `${before}${(0).toFixed(decimals)}${after}`;
  node.nodeValue = written;

  const tween = gsap.to(state, {
    n: Number(match[0]),
    duration: 0.9,
    ease: "power2.out",
    onUpdate: () => {
      // React wrote a newer value while counting: leave it alone.
      if (node.nodeValue !== written) {
        tween.kill();
        return;
      }
      const next = `${before}${state.n.toFixed(decimals)}${after}`;
      if (next !== written) node.nodeValue = written = next;
    },
    onInterrupt: () => {
      if (node.nodeValue === written) node.nodeValue = final;
    },
  });
}

/** Plays the rows, numbers and charts inside a section that is being revealed. */
function playRows(rows: HTMLElement[], delay: number) {
  if (!rows.length) return;
  gsap.set(rows, DURING);
  gsap.fromTo(
    rows,
    { opacity: 0, y: 16, scale: 0.985 },
    { opacity: 1, y: 0, scale: 1, duration: 0.5, ease: "power3.out", stagger: 0.045, delay, overwrite: true, clearProps: CLEAR }
  );
}

/**
 * `onLater` receives the rows that are still below the visible area, so a long
 * list keeps revealing as it is scrolled. Without it only the first rows play.
 */
function playInner(root: Element, delay = 0, onLater?: (rows: HTMLElement[]) => void) {
  const fold = getDashboardScrollContainer()?.getBoundingClientRect().bottom ?? window.innerHeight;
  const groups = [...(root.matches("[data-rows]") ? [root] : []), ...all(root, "[data-rows]")];
  for (const group of groups) {
    // offsetParent is null for the table/card variant hidden at this breakpoint.
    const rows = (Array.from(group.children) as HTMLElement[]).filter((r) => r.offsetParent !== null);
    if (!onLater) {
      playRows(rows.slice(0, MAX_ROWS), delay);
      continue;
    }
    const tops = rows.map((row) => row.getBoundingClientRect().top);
    // A list with its own scroll box clips its lower rows, so the page scroll
    // never brings them into view: play the rows it shows, leave the rest as is.
    if (group.scrollHeight > group.clientHeight + 1) {
      const bottom = Math.min(fold, group.getBoundingClientRect().bottom);
      playRows(rows.filter((_, i) => tops[i]! < bottom), delay + 0.1);
      continue;
    }
    playRows(rows.filter((_, i) => tops[i]! < fold), delay + 0.1);
    onLater(rows.filter((_, i) => tops[i]! >= fold));
  }

  all<HTMLElement>(root, "[data-count]").forEach(countUp);

  const bars = all(root, "[data-bar]");
  if (bars.length) {
    gsap.fromTo(
      bars,
      { scaleX: 0, transformOrigin: "left center" },
      { scaleX: 1, duration: 0.8, ease: "power3.out", stagger: 0.05, delay, clearProps: "transform,transformOrigin" }
    );
  }

  const columns = all(root, "[data-bar-y]");
  if (columns.length) {
    gsap.fromTo(
      columns,
      { yPercent: 101 },
      { yPercent: 0, duration: 0.9, ease: "power3.out", stagger: 0.06, delay, clearProps: "transform" }
    );
  }

  for (const ring of all<SVGCircleElement>(root, "[data-ring]")) {
    gsap.set(ring, { transition: "none" });
    gsap.fromTo(
      ring,
      { strokeDashoffset: Number(ring.getAttribute("stroke-dasharray")) },
      {
        strokeDashoffset: Number(ring.getAttribute("stroke-dashoffset")),
        duration: 1.1,
        ease: "power2.inOut",
        delay,
        clearProps: "strokeDashoffset,transition",
      }
    );
  }

  for (const segment of all<SVGCircleElement>(root, "[data-donut]")) {
    const [length = 0, gap = 0] = (segment.getAttribute("stroke-dasharray") ?? "").split(" ").map(Number);
    gsap.fromTo(
      segment,
      { strokeDasharray: `0 ${length + gap}` },
      { strokeDasharray: `${length} ${gap}`, duration: 0.9, ease: "power2.inOut", delay, clearProps: "strokeDasharray" }
    );
  }

  for (const line of all<SVGPathElement>(root, "[data-draw]")) {
    const length = line.getTotalLength();
    gsap.fromTo(
      line,
      { strokeDasharray: length, strokeDashoffset: length },
      { strokeDashoffset: 0, duration: 1.1, ease: "power2.inOut", delay, clearProps: "strokeDasharray,strokeDashoffset" }
    );
  }

  // Reveals left to right; for a chart whose SVG stretches to fit its box.
  for (const el of all<HTMLElement>(root, "[data-wipe]")) {
    gsap.fromTo(
      el,
      { clipPath: "inset(0 100% 0 0)" },
      { clipPath: "inset(0 0% 0 0)", duration: 1.1, ease: "power2.inOut", delay, clearProps: "clipPath" }
    );
  }

  const fades = all(root, "[data-fade]");
  if (fades.length) {
    gsap.fromTo(fades, { opacity: 0 }, { opacity: 1, duration: 0.4, stagger: 0.04, delay: delay + 0.6, clearProps: "opacity" });
  }
}

function collectSections(root: Element): HTMLElement[] {
  return (Array.from(root.children) as HTMLElement[]).flatMap((child) =>
    child.hasAttribute("data-reveal-group") ? collectSections(child) : [child]
  );
}

/**
 * Lets the glow on .sa-dashboard-card follow the mouse (globals.css). One
 * listener per page, writing two CSS variables at most once a frame.
 */
function useCardSpotlight(ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let frame = 0;
    let last: PointerEvent | null = null;
    const paint = () => {
      frame = 0;
      const card = (last?.target as Element | null)?.closest<HTMLElement>(".sa-dashboard-card");
      if (!card || !last) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${last.clientX - box.left}px`);
      card.style.setProperty("--my", `${last.clientY - box.top}px`);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      last = e;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    root.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      root.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref]);
}

export function DashboardReveal({
  ready = true,
  className,
  children,
}: {
  ready?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Sections already on screen while the data was loading.
  const shownWhileLoading = useRef<Set<Element>>(new Set());

  useGSAP(
    (_context, contextSafe) => {
      const root = ref.current;
      if (!root || !contextSafe) return;
      if (!ready) {
        shownWhileLoading.current = new Set(collectSections(root));
        return;
      }
      if (prefersReducedMotion()) return;

      const sections = collectSections(root);
      const fold = getDashboardScrollContainer()?.getBoundingClientRect().bottom ?? window.innerHeight;
      // Already visible and on screen: keep it in place, play only what is inside.
      const settled = new Set(
        sections.filter((s) => shownWhileLoading.current.has(s) && s.getBoundingClientRect().top < fold)
      );
      const hidden = sections.filter((s) => !settled.has(s));
      if (hidden.length) gsap.set(hidden, { ...SECTION_FROM, ...DURING });

      const laterRows = (rows: HTMLElement[]) => {
        if (!rows.length) return;
        gsap.set(rows, { opacity: 0, ...DURING });
        rows.forEach((row) => observer.observe(row));
      };

      const reveal = contextSafe((entries: IntersectionObserverEntry[]) => {
        const visible = entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement);
        visible.forEach((el) => observer.unobserve(el));
        playRows(visible.filter((el) => !sections.includes(el)), 0);

        const arrived = sections.filter((section) => visible.includes(section));
        arrived.forEach((section, i) => {
          const delay = Math.min(i * 0.06, 0.5);
          if (!settled.has(section)) {
            gsap.to(section, {
              opacity: 1,
              y: 0,
              scale: 1,
              duration: 0.85,
              ease: "expo.out",
              delay,
              clearProps: CLEAR,
            });
          }
          playInner(section, delay, laterRows);
        });
      });

      const observer = new IntersectionObserver((entries) => reveal(entries), {
        root: getDashboardScrollContainer(),
        rootMargin: "0px 0px -12px 0px",
      });
      sections.forEach((section) => observer.observe(section));
      return () => observer.disconnect();
    },
    { scope: ref, dependencies: [ready] }
  );

  useCardSpotlight(ref);

  return (
    <div ref={ref} className={cn("dash-motion", className)}>
      {children}
    </div>
  );
}

export function DashboardSwap({
  id,
  ready = true,
  group = false,
  className,
  children,
}: {
  /** Reveal each child separately in the surrounding DashboardReveal. */
  group?: boolean;
  /** Identifies what is shown, e.g. page and filters. Background refreshes must not change it. */
  id: string;
  /** False while the content for `id` is still loading. */
  ready?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);
  const readyOnMount = useRef(ready);

  useGSAP(
    () => {
      if (!ready || !ref.current || shown.current === id) return;
      const first = shown.current === null;
      shown.current = id;
      // Content present from the start is revealed by the surrounding DashboardReveal;
      // content that arrives later (its own fetch) plays here.
      if ((first && readyOnMount.current) || prefersReducedMotion()) return;
      gsap.set(ref.current, DURING);
      gsap.fromTo(
        ref.current,
        { opacity: first ? 0 : 0.3, y: 8 },
        { opacity: 1, y: 0, duration: 0.35, ease: "power2.out", overwrite: true, clearProps: CLEAR }
      );
      playInner(ref.current);
    },
    { scope: ref, dependencies: [id, ready] }
  );

  return (
    <div ref={ref} data-reveal-group={group || undefined} className={className}>
      {children}
    </div>
  );
}
