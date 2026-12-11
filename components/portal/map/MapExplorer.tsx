"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronUp, LocateFixed, LoaderCircle, MapPin, Search } from "lucide-react";
import { formatDistance, formatPrice } from "@/lib/format";
import type { Coords } from "@/lib/portal/location";
import type { Listing } from "@/lib/portal/types";
import { cn } from "@/lib/utils";
import { FacilityTypeIcon } from "../icons/DisciplineIcon";
import { CHIP_CLASS } from "../ui";
import { FacilityMap, FIT_PADDING, type Padding } from "./FacilityMap";
import { MapListingCard } from "./MapListingCard";
import { distanceKm, groupPlaces, type Place } from "./places";

export interface MapFilterLink { readonly label: string; readonly href: string; readonly active: boolean }

export interface MapExplorerProps {
  readonly listings: readonly Listing[];
  readonly filterLinks: readonly MapFilterLink[];
  readonly listHref: string;
  readonly summary: string;
  /** Compact home layout with small markers and space for the search sheet. */
  readonly compact?: boolean;
  /** Expands the home map to reveal the selected marker's listing card. */
  readonly onExpand?: () => void;
  /** Shows a collapse button; used when the explorer is an expanded overlay. */
  readonly onCollapse?: () => void;
}

type LocateState = "idle" | "locating" | "denied";
/** Ignore carousel intersections while a marker tap scrolls it programmatically. */
const PROGRAMMATIC_SCROLL_MS = 700;
const CARD_VISIBLE_RATIO = 0.7;
/** Preview: brand pill on top, the search sheet overlaps the bottom. */
const COMPACT_PADDING: Padding = { top: 104, bottom: 72, left: 40, right: 40 };
/** Desktop home hero: the search card covers the left ~500px of the map. */
const COMPACT_DESKTOP_PADDING: Padding = { top: 72, bottom: 72, left: 540, right: 96 };
const DESKTOP_QUERY = "(min-width: 64rem)";

function useDesktop() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(DESKTOP_QUERY);
    const sync = () => setDesktop(query.matches === true);
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);
  return desktop;
}

function facilitiesLabel(count: number): string {
  const tens = count % 100, ones = count % 10;
  if (count === 1) return "1 obiekt";
  return `${count} ${ones >= 2 && ones <= 4 && (tens < 12 || tens > 14) ? "obiekty" : "obiektów"}`;
}

export function MapExplorer({ listings, filterLinks, listHref, summary, compact = false, onExpand, onCollapse }: MapExplorerProps) {
  const places = useMemo(() => groupPlaces(listings), [listings]);
  const placeOf = useMemo(() => new Map(places.flatMap((p) => p.slugs.map((slug) => [slug, p.key] as const))), [places]);
  const [selectedKey, setSelectedKey] = useState<string | undefined>();
  const [user, setUser] = useState<Coords>();
  const [locate, setLocate] = useState<LocateState>("idle");
  const railRef = useRef<HTMLUListElement>(null);
  const scrollLock = useRef(0);
  const desktop = useDesktop();

  const selectPlace = useCallback((key: string) => {
    setSelectedKey(key);
    if (compact) onExpand?.();
    const slug = places.find((p) => p.key === key)?.slugs[0];
    const card = slug && railRef.current?.querySelector<HTMLElement>(`[data-slug="${CSS.escape(slug)}"]`);
    if (!card) return;
    scrollLock.current = Date.now() + PROGRAMMATIC_SCROLL_MS;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({ behavior: reduce ? "auto" : "smooth", inline: "start", block: "nearest" });
  }, [places, compact, onExpand]);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    let initial = true; // the first callback reports layout, not a user swipe
    const observer = new IntersectionObserver((entries) => {
      if (initial) { initial = false; return; }
      if (Date.now() < scrollLock.current) return;
      const visible = entries.find((e) => e.isIntersecting);
      const key = visible && placeOf.get((visible.target as HTMLElement).dataset.slug ?? "");
      if (key) setSelectedKey(key);
    }, { root: rail, threshold: CARD_VISIBLE_RATIO });
    rail.querySelectorAll("[data-slug]").forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  }, [placeOf, compact]);

  const requestLocation = () => {
    if (!("geolocation" in navigator)) { setLocate("denied"); return; }
    setLocate("locating");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setUser({ lat: coords.latitude, lng: coords.longitude }); setLocate("idle"); },
      () => setLocate("denied"),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  };

  const typeOf = (place: Place) => listings.find((l) => l.slug === place.slugs[0])?.facility.type ?? "orlik";
  const renderMarker = (place: Place, selected: boolean) => compact ? (
    <span className="facility-marker-body flex flex-col items-center">
      <span className="relative flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground">
        <FacilityTypeIcon type={typeOf(place)} className="size-4" />
        {place.freeToday && <span className="absolute -top-0.5 -right-0.5 size-3 rounded-full border-2 border-background bg-slot-free" />}
      </span>
      <span className="-mt-1 size-2.5 rotate-45 rounded-[1px] bg-primary" aria-hidden />
    </span>
  ) : (
    <span className="facility-marker-body flex flex-col items-center">
      <span className={cn(
        "relative flex h-10 items-center gap-1.5 rounded-full pr-3 pl-1.5 text-sm font-bold whitespace-nowrap transition-colors",
        selected ? "bg-primary text-primary-foreground" : "bg-background text-foreground group-hover:bg-secondary",
      )}>
        <span className={cn("flex size-7 items-center justify-center rounded-full", selected ? "bg-primary-foreground/15" : "bg-secondary")}>
          <FacilityTypeIcon type={typeOf(place)} className="size-4" />
        </span>
        {formatPrice(place.hourlyFromGrosze / 100)}
        {place.slugs.length > 1 && <span className={cn("rounded-full px-1.5 text-xs", selected ? "bg-primary-foreground text-primary" : "bg-foreground text-background")}>{place.slugs.length}</span>}
        {place.freeToday && <span className="absolute -top-1 -right-1 size-3.5 rounded-full border-2 border-background bg-slot-free" title="Wolne dziś" />}
      </span>
      <span className={cn("-mt-1 size-3 rotate-45 rounded-[2px]", selected ? "bg-primary" : "bg-background group-hover:bg-secondary")} aria-hidden />
    </span>
  );

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <FacilityMap places={places} selectedKey={compact ? undefined : selectedKey} user={user} onSelect={selectPlace} renderMarker={renderMarker}
        className={cn("absolute inset-0", compact && "facility-map-compact")} padding={compact ? (desktop ? COMPACT_DESKTOP_PADDING : COMPACT_PADDING) : FIT_PADDING} />
      {!compact && <>

      <header className="map-overlay-top pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-2 px-4 pt-4">
        <div className="flex items-center gap-2">
          {onCollapse && (
            <button type="button" onClick={() => { setSelectedKey(undefined); onCollapse(); }} aria-label="Zwiń mapę"
              className="portal-press pointer-events-auto flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_8px_24px_-12px_oklch(0_0_0/0.4)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              <ChevronUp className="size-5" aria-hidden />
            </button>
          )}
          <Link href={listHref} className="portal-press pointer-events-auto flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-background px-4 text-sm shadow-[0_8px_24px_-12px_oklch(0_0_0/0.4)] focus-visible:outline-2 focus-visible:outline-ring">
            <Search className="size-4 shrink-0" aria-hidden />
            <span className="truncate"><span className="font-semibold">{facilitiesLabel(listings.length)}</span> <span className="text-muted-foreground">· {summary}</span></span>
          </Link>
          <button type="button" onClick={requestLocation} disabled={locate === "locating"} aria-label="Pokaż moją lokalizację"
            className="portal-press pointer-events-auto flex size-11 shrink-0 items-center justify-center rounded-full bg-background shadow-[0_8px_24px_-12px_oklch(0_0_0/0.4)] focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-70">
            {locate === "locating" ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <LocateFixed className="size-5" aria-hidden />}
          </button>
        </div>
        <nav aria-label="Typ obiektu" className="mk-scroll-x pointer-events-auto -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {filterLinks.map((link) => (
            <Link key={link.label} href={link.href} aria-current={link.active ? "true" : undefined} replace scroll={false}
              className={cn(CHIP_CLASS, "shadow-[0_6px_16px_-10px_oklch(0_0_0/0.5)]", link.active ? "bg-primary text-primary-foreground hover:bg-primary" : "bg-background")}>
              {link.label}
            </Link>
          ))}
        </nav>
        <p aria-live="polite" className={cn("pointer-events-auto self-start rounded-full bg-background px-3 py-1.5 text-xs shadow", locate !== "denied" && "sr-only")}>
          {locate === "denied" ? "Brak dostępu do lokalizacji — odległości liczymy od centrum." : ""}
        </p>
      </header>

      <section aria-label="Obiekty na mapie" className="map-rail absolute inset-x-0 bottom-0 z-10 pb-4">
        {listings.length > 0 ? (
          <ul ref={railRef} className="mk-scroll-x flex gap-3 overflow-x-auto scroll-px-4 px-4 pt-6">
            {listings.map((listing) => (
              <li key={listing.slug} data-slug={listing.slug} className="w-[min(340px,calc(100vw-48px))] shrink-0">
                <MapListingCard listing={listing} active={placeOf.get(listing.slug) === selectedKey}
                  distance={user ? formatDistance(distanceKm(user, listing.facility.coords)) : undefined}
                  onFocus={() => setSelectedKey(placeOf.get(listing.slug))} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="mx-4 flex items-center gap-3 rounded-2xl bg-background p-4 shadow-lg">
            <MapPin className="size-6 shrink-0 text-muted-foreground" aria-hidden />
            <p className="text-sm">Brak wolnych terminów dla tych filtrów. <Link href="/mapa" className="font-semibold underline">Pokaż wszystkie</Link></p>
          </div>
        )}
      </section>
      </>}
    </div>
  );
}
