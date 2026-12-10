import { CalendarDays, MapPin } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { formatDateRange, formatPrice } from "@/lib/format";
import type { Facility } from "@/lib/mock/types";
import { FacilityPhoto } from "../photo/FacilityPhoto";

interface BookingSummaryCardProps {
  readonly facility: Facility;
  readonly start: string;
  readonly end: string;
  readonly price: number;
  readonly struck?: boolean;
}

/** Obiekt + termin + cena — wspólne dla podsumowania, holda i bramki. */
export function BookingSummaryCard({ facility, start, end, price, struck = false }: BookingSummaryCardProps) {
  return (
    <Card className="mk-surface gap-0 overflow-hidden p-0">
      <div className="flex items-center gap-3 p-3">
        <div className="w-20 shrink-0 overflow-hidden rounded-[calc(var(--radius)-4px)]">
          <FacilityPhoto facility={facility} width={80} height={64} />
        </div>
        <div className="flex min-w-0 flex-col">
          <span className="truncate font-semibold">{facility.name}</span>
          <span className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-3.5" aria-hidden /> {facility.address}
          </span>
        </div>
      </div>
      <Separator />
      <div className="flex items-center justify-between gap-3 p-4">
        <span className={`flex items-center gap-2 font-medium ${struck ? "text-muted-foreground line-through" : ""}`}>
          <CalendarDays className="size-5" aria-hidden /> {formatDateRange(start, end)}
        </span>
        <span className="text-lg font-bold">{formatPrice(price)}</span>
      </div>
    </Card>
  );
}
