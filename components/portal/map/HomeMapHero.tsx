"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { Map as MapIcon, MapPin } from "lucide-react";
import type { Listing } from "@/lib/portal/types";
import { cn } from "@/lib/utils";
import { StaffLoginIconLink } from "@/components/portal/staff-entry/StaffEntry";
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
 * The interactive home map can expand in place from the map button, a marker
 * or the search sheet handle. Both layouts share the same map instance.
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
    <section aria-labelledby="start-heading" className="lg:relative">
      <div ref={slotRef} className="relative h-72 sm:h-80 lg:h-[36rem]">
        <div ref={frameRef} tabIndex={-1} aria-label={expanded ? "Mapa obiektów — pełny ekran" : undefined} role={expanded ? "dialog" : undefined} aria-modal={expanded || undefined}
          className={cn("flex flex-col overflow-hidden outline-none", expanded
            ? "fixed inset-x-0 top-(--portal-header-height) bottom-[var(--portal-nav-height)] z-30 bg-background"
            : "absolute inset-0 sm:rounded-b-2xl lg:rounded-3xl")}>
          <MapExplorer listings={listings} filterLinks={filterLinks} listHref={listHref} summary={summary}
            compact={!expanded} onExpand={expand} onCollapse={collapse} />
          {!expanded && <>
            <div className="pointer-events-none absolute inset-x-4 top-4 z-20 flex items-center gap-2">
              <p className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-full bg-background px-4 text-sm font-semibold shadow-sm lg:hidden">
                <MapPin className="size-4 shrink-0" aria-hidden /> <span className="truncate"><span className="max-[399px]:hidden">Sport po dzwonku · </span>Lublin</span>
              </p>
              <StaffLoginIconLink className="pointer-events-auto ml-auto shrink-0 lg:hidden" />
              <button type="button" onClick={expand} aria-label="Otwórz mapę na pełnym ekranie"
                className="portal-press pointer-events-auto inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring lg:ml-auto">
                <MapIcon className="size-4" aria-hidden /> Mapa
              </button>
            </div>
          </>}
        </div>
      </div>
      <div className="home-search relative -mt-6 rounded-t-3xl bg-background px-4 pt-1 shadow-[0_-8px_24px_-12px_oklch(0_0_0/0.25)] sm:mx-auto sm:max-w-xl lg:absolute lg:top-8 lg:left-8 lg:z-20 lg:mx-0 lg:mt-0 lg:w-[27rem] lg:rounded-3xl lg:p-6 lg:shadow-[0_24px_60px_-24px_oklch(0_0_0/0.45)]">
        <button type="button" onClick={expand} {...pull} tabIndex={-1} aria-hidden
          className="group mx-auto mb-2 flex h-6 w-24 cursor-grab lg:hidden items-center justify-center active:cursor-grabbing">
          <span className="h-1 w-10 rounded-full bg-border transition-[background-color,scale] duration-150 group-hover:bg-muted-foreground group-active:scale-x-125" />
        </button>
        {children}
      </div>
    </section>
  );
}
