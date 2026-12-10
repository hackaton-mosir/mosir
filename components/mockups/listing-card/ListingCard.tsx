import Link from "next/link";
import { MapPin } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDistance, formatTime, formatWeekdayShort } from "@/lib/format";
import { bookingHref } from "@/lib/mock/booking";
import { MOCK_NOW } from "@/lib/mock/clock";
import { FACILITY_TYPE_LABEL, getFacility, getSchool } from "@/lib/mock/facilities";
import type { Listing } from "@/lib/mock/listings";
import { formatPriceFrom } from "@/lib/mock/pricing";
import { cn } from "@/lib/utils";
import { FacilityPhoto } from "../photo/FacilityPhoto";
import { screenHref, type Variant } from "../variant";

interface ListingCardProps {
  readonly variant: Variant;
  readonly listing: Listing;
  readonly className?: string;
}

function timeLabel(iso: string): string {
  const sameDay = formatWeekdayShort(iso) === formatWeekdayShort(MOCK_NOW);
  return sameDay ? formatTime(iso) : `${formatWeekdayShort(iso)} ${formatTime(iso)}`;
}

export function ListingCard({ variant, listing, className }: ListingCardProps) {
  const facility = getFacility(listing.facilityId);
  const school = getSchool(facility.schoolId);
  const isCatalog = variant === "miejski";

  return (
    <Card className={cn("mk-surface gap-0 overflow-hidden p-0", className)}>
      <Link href={bookingHref(screenHref(variant, "ogloszenie"), facility.id)} className="group block focus-visible:outline-none">
        <FacilityPhoto facility={facility} width={390} height={isCatalog ? 200 : 120} />
        <div className="flex flex-col gap-1 px-4 pt-3">
          <div className="flex items-start justify-between gap-3">
            <h3 className="mk-heading text-lg group-hover:underline group-focus-visible:underline">{listing.title}</h3>
            <Badge variant="secondary" className="mt-0.5">{FACILITY_TYPE_LABEL[facility.type]}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{school.name}</p>
          <p className="flex items-center gap-1 text-sm">
            <MapPin className="size-4 text-muted-foreground" aria-hidden />
            {formatDistance(facility.distanceKm)} · <span className="font-semibold">{formatPriceFrom(facility)}</span>
          </p>
        </div>
      </Link>
      <div className="flex gap-2 px-4 pt-3 pb-4" aria-label="Najbliższe wolne godziny">
        {listing.nextFree.map((iso) => (
          <Button
            key={iso}
            asChild
            variant="secondary"
            className="h-11 flex-1 rounded-[var(--radius)] text-sm font-semibold text-slot-free"
          >
            <Link href={bookingHref(screenHref(variant, "podsumowanie"), facility.id, iso)}>{timeLabel(iso)}</Link>
          </Button>
        ))}
      </div>
    </Card>
  );
}
