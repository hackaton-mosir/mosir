import { CalendarDays, MapPin } from "lucide-react";
import { FacilityPhoto } from "@/components/portal/facility-photo/FacilityPhoto";
import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { formatDateRange, formatPrice } from "@/lib/format";
import type { Listing, Quote } from "@/lib/portal/types";

export function BookingSummaryCard({ listing, quote }: { readonly listing: Listing; readonly quote: Quote }) {
  return (
    <Card className="booking-reveal mk-surface gap-0 overflow-hidden p-0">
      <div className="flex items-center gap-3 p-3">
        <div className="w-20 shrink-0 overflow-hidden rounded-lg">
          <FacilityPhoto facility={listing.facility} width={80} height={72} />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="mk-heading text-lg wrap-anywhere">{listing.title}</h2>
          <p className="text-sm text-muted-foreground wrap-anywhere">{listing.school.name}</p>
          <p className="flex items-start gap-1 text-sm text-muted-foreground">
            <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden /><span className="min-w-0 wrap-anywhere">{listing.facility.address}</span>
          </p>
        </div>
      </div>
      <Separator />
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <p className="flex min-w-0 items-start gap-2 font-medium">
          <CalendarDays className="mt-0.5 size-5 shrink-0" aria-hidden /><span>{formatDateRange(quote.start, quote.end)}</span>
        </p>
        <p className="ml-auto text-lg font-bold whitespace-nowrap">{formatPrice(quote.priceGrosze / 100)}</p>
      </div>
    </Card>
  );
}
