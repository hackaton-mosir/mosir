import Link from "next/link";
import { ChevronRight, MapPin } from "lucide-react";

import { formatDateRange, formatPrice } from "@/lib/format";
import type { NearbyAlternative } from "@/lib/portal/nearby";

export interface NearbyAlternativesProps {
  readonly alternatives: readonly NearbyAlternative[];
  readonly heading?: string;
}

const distanceLabel = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km.toLocaleString("pl-PL", { maximumFractionDigits: 1 })} km`);

/** Other facilities of the same kind, free for exactly the time the resident wanted. */
export function NearbyAlternatives({ alternatives, heading = "Wolne w tym samym czasie w pobliżu" }: NearbyAlternativesProps) {
  if (alternatives.length === 0) return null;
  return (
    <section aria-labelledby="w-poblizu" className="flex flex-col gap-3">
      <h3 id="w-poblizu" className="mk-heading text-lg">{heading}</h3>
      <ul className="flex flex-col gap-2">
        {alternatives.map((alternative) => (
          <li key={alternative.slug}>
            <Link
              prefetch={false}
              href={`/o/${encodeURIComponent(alternative.slug)}/rezerwuj?${new URLSearchParams({ start: alternative.start, slots: String(alternative.slots) })}`}
              className="portal-press flex min-h-16 items-center gap-3 rounded-xl border border-slot-free bg-slot-free/5 p-3 transition-colors hover:bg-slot-free/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-sm font-semibold wrap-anywhere">{alternative.title}</span>
                <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1 font-medium text-foreground">
                    <MapPin className="size-3" aria-hidden />
                    <span className="sr-only">Odległość: </span>{distanceLabel(alternative.distanceKm)}
                  </span>
                  <span>{alternative.district}</span>
                </span>
                <span className="text-xs">{formatDateRange(alternative.start, alternative.end)}</span>
              </span>
              <span className="font-bold whitespace-nowrap text-slot-free">{formatPrice(alternative.priceGrosze / 100)}</span>
              <ChevronRight className="size-5 shrink-0" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
