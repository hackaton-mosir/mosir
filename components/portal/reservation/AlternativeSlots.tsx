import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { formatDateRange, formatPrice } from "@/lib/format";
import type { Quote } from "@/lib/portal/types";

export function AlternativeSlots({ alternatives }: { readonly alternatives: readonly Quote[] }) {
  return <section aria-labelledby="alternatives-title" className="flex flex-col gap-3">
    <h2 id="alternatives-title" className="mk-heading text-xl">Wolne w tym samym miejscu</h2>
    {alternatives.length ? <ul className="flex flex-col gap-2">{alternatives.map((slot) => <li key={slot.start}>
      <Link href={`/o/${slot.slug}/rezerwuj?${new URLSearchParams({ start: slot.start, slots: String(slot.slots) })}`}
        className="flex min-h-16 items-center gap-2 rounded-xl border border-slot-free/40 p-3 hover:bg-slot-free/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <span className="min-w-0 flex-1 font-semibold">{formatDateRange(slot.start, slot.end)}</span>
        <span className="shrink-0 font-bold text-slot-free">{formatPrice(slot.priceGrosze / 100)}</span>
        <ChevronRight className="size-5 shrink-0" aria-hidden />
      </Link>
    </li>)}</ul> : <p className="text-muted-foreground">Brak wolnych terminów o tej samej długości. Sprawdź inne obiekty w wyszukiwarce.</p>}
  </section>;
}
