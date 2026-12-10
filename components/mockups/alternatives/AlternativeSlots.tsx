import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { bookingHref } from "@/lib/mock/booking";
import { formatDateRange, formatPrice } from "@/lib/format";

interface Alternative {
  readonly start: string;
  readonly end: string;
  readonly price: number;
}

interface AlternativeSlotsProps {
  readonly title: string;
  readonly alternatives: readonly Alternative[];
  readonly facilityId: string;
  readonly href: string;
}

/** Lista propozycji terminów — duże wiersze z ceną, prowadzą do podsumowania. */
export function AlternativeSlots({ title, alternatives, facilityId, href }: AlternativeSlotsProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-2">
      <h2 className="mk-heading text-lg">{title}</h2>
      <ul className="flex flex-col gap-2">
        {alternatives.map((a) => (
          <li key={a.start}>
            <Link
              href={bookingHref(href, facilityId, a.start)}
              className="mk-surface flex min-h-16 items-center gap-3 rounded-[var(--radius)] border border-slot-free/40 bg-card px-4 transition-colors hover:border-slot-free focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <span className="size-2.5 shrink-0 rounded-full bg-slot-free" aria-hidden />
              <span className="flex-1 font-semibold">{formatDateRange(a.start, a.end)}</span>
              <span className="font-bold text-slot-free">{formatPrice(a.price)}</span>
              <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
