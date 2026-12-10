import { MapPin, TriangleAlert } from "lucide-react";

import { DisciplineIcon } from "@/components/portal/icons/DisciplineIcon";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import type { Listing } from "@/lib/portal/types";
import { ListingGallery } from "./ListingGallery";

export function ListingHeader({ listing }: { readonly listing: Listing }) {
  const { facility, school } = listing;
  return (
    <>
      {facility.notice && (
        <Alert className="border-state-hold/40 bg-state-hold/10 text-foreground">
          <TriangleAlert className="text-state-hold" aria-hidden />
          <AlertTitle>Komunikat obiektu</AlertTitle>
          <AlertDescription className="text-foreground/80">{facility.notice}</AlertDescription>
        </Alert>
      )}
      <ListingGallery facility={facility} />
      <div className="flex min-w-0 flex-col gap-2">
        <h2 className="mk-heading text-[30px] wrap-anywhere">{listing.title}</h2>
        <p className="text-muted-foreground wrap-anywhere">{school.name}</p>
        <a
          href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${facility.address}, Lublin`)}`}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-11 items-center gap-2 rounded-lg text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <MapPin className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 wrap-anywhere">{facility.address} · {facility.district}<span className="sr-only"> — otwórz mapę w nowej karcie</span></span>
        </a>
        <ul className="flex flex-wrap gap-2" aria-label="Dyscypliny i udogodnienia">
          {facility.disciplines.map((discipline) => (
            <li key={discipline} className="min-w-0 max-w-full">
              <Badge className="min-h-8 max-w-full gap-1.5 whitespace-normal px-3 text-sm">
                <DisciplineIcon discipline={discipline} className="size-4! shrink-0" /> {discipline}
              </Badge>
            </li>
          ))}
          {facility.amenities.map((amenity) => (
            <li key={amenity} className="min-w-0 max-w-full">
              <Badge variant="outline" className="min-h-8 max-w-full whitespace-normal px-3 text-sm wrap-anywhere">{amenity}</Badge>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
