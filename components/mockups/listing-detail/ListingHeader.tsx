import Link from "next/link";
import { ChevronLeft, MapPin, TriangleAlert } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Carousel, CarouselContent, CarouselItem } from "@/components/ui/carousel";
import { formatDistance } from "@/lib/format";
import { getSchool } from "@/lib/mock/facilities";
import type { Facility } from "@/lib/mock/types";
import { DisciplineIcon } from "../icons/DisciplineIcon";
import { MockMap } from "../mock-map/MockMap";
import { FacilityPhoto } from "../photo/FacilityPhoto";
import type { Variant } from "../variant";

const PHOTO_COUNT = 3;

interface ListingHeaderProps {
  readonly variant: Variant;
  readonly facility: Facility;
  readonly backHref: string;
}

/** Galeria, tytuł, szkoła, adres z mini mapą, dyscypliny i udogodnienia. */
export function ListingHeader({ variant, facility, backHref }: ListingHeaderProps) {
  const school = getSchool(facility.schoolId);
  const photoHeight = variant === "miejski" ? 300 : 230;

  return (
    <>
      <div className="relative">
        <Carousel opts={{ loop: true }} aria-label="Zdjęcia obiektu">
          <CarouselContent className="ml-0">
            {Array.from({ length: PHOTO_COUNT }, (_, i) => (
              <CarouselItem key={i} className="pl-0">
                <FacilityPhoto facility={facility} index={i} width={390} height={photoHeight} />
              </CarouselItem>
            ))}
          </CarouselContent>
        </Carousel>
        <Button asChild size="icon-lg" variant="secondary" className="absolute top-3 left-3 size-11 rounded-full shadow-md">
          <Link href={backHref} aria-label="Wróć do wyników"><ChevronLeft className="size-6" /></Link>
        </Button>
        <span className="absolute bottom-3 left-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white">1 / {PHOTO_COUNT}</span>
      </div>

      {facility.notice && (
        <Alert className="mx-4 mt-4 w-auto border-state-hold/40 bg-state-hold/10 text-foreground">
          <TriangleAlert className="text-state-hold" />
          <AlertTitle>Komunikat obiektu</AlertTitle>
          <AlertDescription className="text-foreground/80">{facility.notice}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-col gap-1 px-4 pt-4">
        <h1 className="mk-heading text-[1.85rem]">{facility.name}</h1>
        <p className="text-muted-foreground">{school.name}</p>
      </div>

      <div className="mx-4 mt-4 flex items-center gap-3 overflow-hidden rounded-[var(--radius)] bg-secondary">
        <div className="h-20 w-24 shrink-0">
          <MockMap pins={[{ x: 50, y: 55, label: facility.name, active: true }]} title={`Mapa: ${facility.address}`} />
        </div>
        <p className="flex flex-col py-2 pr-3 text-sm">
          <span className="font-semibold">{facility.address}</span>
          <span className="flex items-center gap-1 text-muted-foreground">
            <MapPin className="size-3.5" aria-hidden /> {formatDistance(facility.distanceKm)} od Ciebie · {facility.district}
          </span>
        </p>
      </div>

      <div className="flex flex-wrap gap-2 px-4 pt-4">
        {facility.disciplines.map((d) => (
          <Badge key={d} className="h-8 gap-1.5 px-3 text-sm first-letter:uppercase">
            <DisciplineIcon discipline={d} className="size-4!" /> {d}
          </Badge>
        ))}
        {facility.amenities.map((a) => (
          <Badge key={a} variant="outline" className="h-8 px-3 text-sm">{a}</Badge>
        ))}
      </div>
    </>
  );
}
