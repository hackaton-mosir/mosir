import Link from "next/link";
import { MapPin } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDistance, formatPrice, formatTime, formatWeekdayShort } from "@/lib/format";
import type { Listing } from "@/lib/portal/types";
import { cn } from "@/lib/utils";
import { FacilityPhoto } from "../facility-photo/FacilityPhoto";

export interface ListingCardProps {
  readonly listing: Listing;
  readonly href?: string;
  readonly className?: string;
}

export function ListingCard({ listing, href = `/o/${listing.slug}`, className }: ListingCardProps) {
  const { facility, school } = listing;
  const hourlyPrice = listing.priceFromGrosze / 100 * 60 / facility.slotMinutes;
  return (
    <Card className={cn("mk-surface gap-0 overflow-hidden p-0", className)}>
      <Link href={href} className="listing-preview group block rounded-[var(--radius)] focus-visible:outline-2 focus-visible:outline-ring">
        <FacilityPhoto facility={facility} width={390} height={120} />
        <div className="flex flex-col gap-1 px-4 pt-3">
          <div className="flex items-start justify-between gap-3">
            <h3 className="mk-heading min-w-0 text-lg group-hover:underline">{listing.title}</h3>
            <Badge variant="secondary" className="mt-0.5 shrink-0">{listing.typeLabel}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{school.name}</p>
          <p className="flex flex-wrap items-center gap-1 text-sm">
            <MapPin className="size-4 text-muted-foreground" aria-hidden />
            {facility.distanceKm > 0 ? `${formatDistance(facility.distanceKm)} · ` : `${facility.district} · `} <span className="font-semibold">od {formatPrice(hourlyPrice)}/h</span>
          </p>
        </div>
      </Link>
      <div className="flex gap-2 px-4 pt-3 pb-4" aria-label="Najbliższe wolne godziny">
        {listing.nextFree.slice(0, 3).map((slot) => (
          <Button key={slot.start} asChild variant="secondary" className="h-11 min-w-0 flex-1 rounded-[var(--radius)] px-1 text-sm font-semibold text-slot-free">
            <Link href={`/o/${listing.slug}/rezerwuj?${new URLSearchParams({ start: slot.start })}`}>
              {formatWeekdayShort(slot.start)} {formatTime(slot.start)}
            </Link>
          </Button>
        ))}
      </div>
    </Card>
  );
}
