"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Map as MapIcon, MapPin } from "lucide-react";
import type { Listing } from "@/lib/portal/types";
import { cn } from "@/lib/utils";
import { MapExplorer, type MapFilterLink } from "./MapExplorer";
import { usePullDown } from "./usePullDown";

export interface HomeMapHeroProps {
  readonly listings: readonly Listing[];
  readonly filterLinks: readonly MapFilterLink[];
  readonly listHref: string;
  readonly summary: string;
  /** Search sheet content rendered on the server. */
  readonly children: ReactNode;
}

const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const EXPAND_MS = 440;
const COLLAPSE_MS = 320;
const PREVIEW_RADIUS_PX = 16;

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** clip-path that crops the full-screen frame back to the preview slot. */
function clipTo(slot: DOMRect, frame: DOMRect): string {
  return `inset(${slot.top - frame.top}px ${frame.right - slot.right}px ${frame.bottom - slot.bottom}px ${slot.left - frame.left}px round ${PREVIEW_RADIUS_PX}px)`;
}
const FULL_CLIP = "inset(0px 0px 0px 0px round 0px)";

/**
 * Live map preview on the home screen. Tap it, press „Otwórz mapę” or pull down
 * (on the map or the sheet handle) to expand it full screen in place; one map
 * instance survives both states, only its frame and padding change.
 */
export function HomeMapHero({ listings, filterLinks, listHref, summary, children }: HomeMapHeroProps) {
  const [expanded, setExpanded] = useState(false);
  const slotRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const animating = useRef(false);

  const expand = () => {
    const slot = slotRef.current, frame = frameRef.current;
    if (expanded || animating.current || !slot || !frame) return;
    window.scrollTo({ top: 0 });
    const from = slot.getBoundingClientRect();
    flushSync(() => setExpanded(true));
    if (reducedMotion()) return;
    animating.current = true;
    const animation = frame.animate([{ clipPath: clipTo(from, frame.getBoundingClientRect()) }, { clipPath: FULL_CLIP }], { duration: EXPAND_MS, easing: EASE_OUT });
    animation.onfinish = animation.oncancel = () => { animating.current = false; };
  };

  const collapse = () => {
    const slot = slotRef.current, frame = frameRef.current;
    if (!expanded || animating.current || !slot || !frame) return;
    if (reducedMotion()) { setExpanded(false); return; }
    animating.current = true;
    const animation = frame.animate([{ clipPath: FULL_CLIP }, { clipPath: clipTo(slot.getBoundingClientRect(), frame.getBoundingClientRect()) }], { duration: COLLAPSE_MS, easing: EASE_OUT, fill: "forwards" });
    animation.onfinish = () => {
      flushSync(() => setExpanded(false));
      animation.cancel();
      animating.current = false;
    };
  };

  const pull = usePullDown(expand);

  useEffect(() => {
    if (!expanded) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = "hidden";
    frameRef.current?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") collapse(); };
    window.addEventListener("keydown", onKey);
    return () => { root.style.overflow = previous; window.removeEventListener("keydown", onKey); };
    // collapse reads refs only; re-binding on every render is unnecessary
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);

  return (
    <section aria-labelledby="start-heading">
      <div ref={slotRef} className="relative h-72 sm:h-80">
        <div ref={frameRef} tabIndex={-1} aria-label={expanded ? "Mapa obiektów — pełny ekran" : undefined} role={expanded ? "dialog" : undefined} aria-modal={expanded || undefined}
          className={cn("flex flex-col overflow-hidden outline-none", expanded
            ? "fixed inset-x-0 top-0 bottom-[var(--portal-nav-height)] z-30 bg-background"
            : "absolute inset-0 sm:rounded-b-2xl")}>
          <MapExplorer listings={listings} filterLinks={filterLinks} listHref={listHref} summary={summary}
            compact={!expanded} onCollapse={collapse} />
          {!expanded && <>
            <button type="button" onClick={expand} {...pull} aria-label="Powiększ mapę obiektów"
              className="absolute inset-0 z-10 cursor-zoom-in focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-ring" />
            <p className="pointer-events-none absolute top-4 left-4 z-20 inline-flex min-h-11 items-center gap-2 rounded-full bg-background px-4 text-sm font-semibold shadow-sm">
              <MapPin className="size-4" aria-hidden /> Sport po dzwonku · Lublin
            </p>
            <button type="button" onClick={expand} tabIndex={-1} aria-hidden
              className="portal-press absolute top-4 right-4 z-20 inline-flex min-h-11 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-md">
              <MapIcon className="size-4" aria-hidden /> Mapa
            </button>
            <p className="pointer-events-none absolute inset-x-0 bottom-8 z-20 flex justify-center" aria-hidden>
              <span className="map-pull-hint rounded-full bg-background/90 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">Przeciągnij w dół, by powiększyć</span>
            </p>
          </>}
        </div>
      </div>
      <div className="home-search relative -mt-6 rounded-t-3xl bg-background px-4 pt-1 shadow-[0_-8px_24px_-12px_oklch(0_0_0/0.25)] sm:mx-auto sm:max-w-xl">
        <button type="button" onClick={expand} {...pull} tabIndex={-1} aria-hidden
          className="group mx-auto mb-2 flex h-6 w-24 cursor-grab items-center justify-center active:cursor-grabbing">
          <span className="h-1 w-10 rounded-full bg-border transition-[background-color,scale] duration-150 group-hover:bg-muted-foreground group-active:scale-x-125" />
        </button>
        {children}
      </div>
    </section>
  );
}
