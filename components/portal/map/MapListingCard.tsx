import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { formatPrice, formatTime, formatWeekdayShort } from "@/lib/format";
import type { Listing } from "@/lib/portal/types";
import { cn } from "@/lib/utils";
import { FacilityPhoto } from "../facility-photo/FacilityPhoto";

export interface MapListingCardProps {
  readonly listing: Listing;
  readonly active: boolean;
  /** Real distance from the visitor, once they share location. */
  readonly distance?: string;
  readonly onFocus?: () => void;
}

/** Compact card for the map rail: photo, price, next free slot as a direct booking link. */
export function MapListingCard({ listing, active, distance, onFocus }: MapListingCardProps) {
  const { facility, school } = listing;
  const hourly = listing.priceFromGrosze / 100 * 60 / facility.slotMinutes;
  const next = listing.nextFree[0];
  return (
    <article onFocusCapture={onFocus} data-active={active || undefined}
      className={cn("map-card flex overflow-hidden rounded-2xl bg-background shadow-[0_12px_32px_-14px_oklch(0_0_0/0.45)] ring-2 transition-[box-shadow] duration-200",
        active ? "ring-primary" : "ring-transparent")}>
      <Link href={`/o/${listing.slug}`} className="w-24 shrink-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring" tabIndex={-1} aria-hidden>
        <FacilityPhoto facility={facility} width={96} height={128} className="h-full" />
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1 p-3">
        <Link href={`/o/${listing.slug}`} className="group flex items-start justify-between gap-2 focus-visible:outline-2 focus-visible:outline-ring">
          <h3 className="mk-heading min-w-0 truncate text-base group-hover:underline">{listing.title}</h3>
          <ChevronRight className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        </Link>
        <p className="truncate text-xs text-muted-foreground">{school.name} · {distance ?? facility.district}</p>
        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
          <p className="text-sm"><span className="font-bold">{formatPrice(hourly)}</span><span className="text-muted-foreground">/h</span></p>
          {next && (
            <Link href={`/o/${listing.slug}/rezerwuj?${new URLSearchParams({ start: next.start })}`}
              className="portal-press inline-flex h-11 items-center rounded-full bg-secondary px-3 text-xs font-semibold text-slot-free hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring"
              aria-label={`Zarezerwuj ${listing.title}: ${formatWeekdayShort(next.start)} ${formatTime(next.start)}`}>
              {formatWeekdayShort(next.start)} {formatTime(next.start)}
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
