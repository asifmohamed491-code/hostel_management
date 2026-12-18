// WardenMotion.tsx
//
// The single animation system for every Warden page.
//
//   <WardenReveal>  Wraps a page's LOADED content. Render the skeleton until the
//                   data has arrived and this afterwards: the animation starts
//                   when it mounts, so it can never run before the data is there.
//                   Each section then plays once, when it is scrolled into view.
//   <WardenSwap>    Replays a short transition when its content is replaced
//                   (next page, filter, date), again only once the data is ready.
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

import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { getDashboardScrollContainer, gsap, prefersReducedMotion, useGSAP } from "@/lib/gsap-plugins";

/** Most rows animated when a list is replaced; the rest are below the fold. */
const MAX_ROWS = 12;

// CSS transitions on the same properties would fight GSAP on every frame, so they
// are off during a tween and restored with everything else when it ends.
const DURING = { transition: "none", willChange: "transform, opacity" };
const CLEAR = "opacity,transform,transition,willChange";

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
    { opacity: 0, y: 12 },
    { opacity: 1, y: 0, duration: 0.4, ease: "power2.out", stagger: 0.04, delay, overwrite: true, clearProps: CLEAR }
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

export function WardenReveal({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useGSAP(
    (_context, contextSafe) => {
      const root = ref.current;
      if (!root || !contextSafe || prefersReducedMotion()) return;

      const sections = collectSections(root);
      gsap.set(sections, { opacity: 0, y: 22, ...DURING });

      const reveal = contextSafe((entries: IntersectionObserverEntry[]) => {
        const visible = entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement);
        visible.forEach((el) => observer.unobserve(el));
        playRows(visible.filter((el) => !sections.includes(el)), 0);

        const arrived = sections.filter((section) => visible.includes(section));
        arrived.forEach((section, i) => {
          const delay = Math.min(i * 0.06, 0.5);
          gsap.to(section, {
            opacity: 1,
            y: 0,
            duration: 0.55,
            ease: "power3.out",
            delay,
            clearProps: CLEAR,
          });
          playInner(section, delay, (rows) => {
            if (!rows.length) return;
            gsap.set(rows, { opacity: 0, ...DURING });
            rows.forEach((row) => observer.observe(row));
          });
        });
      });

      const observer = new IntersectionObserver((entries) => reveal(entries), {
        root: getDashboardScrollContainer(),
        rootMargin: "0px 0px -12px 0px",
      });
      sections.forEach((section) => observer.observe(section));
      return () => observer.disconnect();
    },
    { scope: ref }
  );

  return (
    <div ref={ref} className={cn("warden-motion", className)}>
      {children}
    </div>
  );
}

export function WardenSwap({
  id,
  ready = true,
  className,
  children,
}: {
  /** Identifies what is shown, e.g. page and filters. Background refreshes must not change it. */
  id: string;
  /** False while the content for `id` is still loading. */
  ready?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useRef<string | null>(null);

  useGSAP(
    () => {
      if (!ready || !ref.current || shown.current === id) return;
      const first = shown.current === null;
      shown.current = id;
      // The first appearance belongs to the surrounding WardenReveal.
      if (first || prefersReducedMotion()) return;
      gsap.set(ref.current, DURING);
      gsap.fromTo(
        ref.current,
        { opacity: 0.3, y: 8 },
        { opacity: 1, y: 0, duration: 0.35, ease: "power2.out", overwrite: true, clearProps: CLEAR }
      );
      playInner(ref.current);
    },
    { scope: ref, dependencies: [id, ready] }
  );

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
