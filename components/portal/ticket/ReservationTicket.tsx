import { CircleCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatDateRange, formatPrice, formatTimeRange } from "@/lib/format";
import type { Listing, Reservation } from "@/lib/portal/types";

export function ReservationTicket({ reservation: r, listing }: { readonly reservation: Reservation; readonly listing: Listing }) {
  return <>
    <article aria-label="Bilet z kodem wejścia" className="booking-reveal overflow-hidden rounded-xl border border-border">
      <div className="flex flex-col gap-2 p-4">
        <Badge className="h-8 gap-1.5 self-start bg-state-ok/15 px-3 text-sm text-state-ok"><CircleCheck className="ticket-check" aria-hidden /> Opłacona</Badge>
        <h2 className="mk-heading text-3xl leading-tight">{listing.facility.name}</h2>
        <p className="text-sm text-muted-foreground">{listing.facility.address}</p>
        <p className="pt-2 text-base font-semibold">{formatDateRange(r.start, r.end)}</p>
      </div>
      <div className="relative my-2 border-t-2 border-dashed border-border" aria-hidden>
        <span className="absolute -top-3 -left-3 size-6 rounded-full border border-border bg-background" />
        <span className="absolute -top-3 -right-3 size-6 rounded-full border border-border bg-background" />
      </div>
      <div className="p-4">
        <div className="flex min-w-0 flex-col items-center gap-3 rounded-xl bg-secondary px-3 py-5">
          <span className="text-center text-sm font-semibold tracking-wide text-muted-foreground uppercase">PIN do wejścia</span>
          <div role="img" aria-label={`PIN: ${r.pin.split("").join(" ")}`} className="grid w-full gap-1.5" style={{ gridTemplateColumns: `repeat(${r.pin.length}, minmax(0, 1fr))`, maxWidth: r.pin.length * 60 + (r.pin.length - 1) * 6 }}>
            {r.pin.split("").map((digit, index) => <span key={index} aria-hidden className="flex h-18 min-w-0 items-center justify-center rounded-xl border-2 border-primary bg-background font-mono text-4xl font-bold">{digit}</span>)}
          </div>
          {r.windows.length === 1 ? <span className="text-center text-sm font-medium">Działa {formatTimeRange(r.validFrom, r.validTo)}</span> : <div className="flex flex-col gap-2 text-sm"><p className="font-semibold">PIN działa tylko w tych oknach:</p>{r.windows.map(w => <p key={w.from}>{formatDateRange(w.from, w.to)}</p>)}</div>}
        </div>
      </div>
      <p className="flex justify-between gap-3 px-4 pb-4 text-sm"><span className="text-muted-foreground">Zapłacono</span><strong>{formatPrice(r.priceGrosze / 100)}</strong></p>
    </article>
    <section aria-labelledby="entry-title" className="flex flex-col gap-3">
      <h2 id="entry-title" className="mk-heading text-xl">Jak wejść</h2>
      <p className="text-muted-foreground">Wpisz PIN na klawiaturze przy każdym z poniższych punktów. Kod działa tylko na tej ścieżce i w podanym oknie.</p>
      <ol className="flex flex-col gap-3">{r.entryPath.map((step, index) => <li key={`${index}-${step}`} className="flex items-start gap-3">
        <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{index + 1}</span>
        <span className="pt-1.5">{step}</span>
      </li>)}</ol>
    </section>
  </>;
}
