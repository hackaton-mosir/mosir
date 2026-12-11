import { Suspense } from "react";
import Link from "next/link";
import { CalendarClock, Map as MapIcon, SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { ListingCard } from "@/components/portal/listing-card/ListingCard";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { SearchToolbar } from "@/components/portal/search/SearchToolbar";
import { readSearchFilters, searchHref, searchSummary } from "@/components/portal/search/query";
import { CTA_SECONDARY_CLASS } from "@/components/portal/ui";
import { formatDateRange, formatPrice } from "@/lib/format";
import { searchListings } from "@/lib/portal";
import type { Listing } from "@/lib/portal/types";
import SearchLoading from "./loading";

export default function SearchPage(props: PageProps<"/szukaj">) {
  return <Suspense fallback={<SearchLoading />}><SearchContent {...props} /></Suspense>;
}

async function SearchContent({ searchParams }: PageProps<"/szukaj">) {
  const filters = readSearchFilters(await searchParams);
  const { listings, total, today } = await searchListings(filters);
  const alternative = total === 0 ? (await searchListings({ sort: "earliest" })).listings[0] : undefined;
  const summary = searchSummary(filters);
  return (
    <PortalShell header={<AppBar title="Wyniki" backHref="/" wide />} tabPage className="lg:max-w-6xl lg:px-6">
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-x-6 lg:gap-y-4">
        <h2 className="mk-heading text-[32px] lg:col-span-2 lg:text-[40px]">Wolne terminy</h2>
        <p className="flex min-h-12 items-center gap-2 rounded-xl bg-secondary px-4 py-3 text-sm font-medium wrap-anywhere lg:col-span-2">
          <CalendarClock className="size-5 shrink-0" aria-hidden /> {summary}
        </p>
        <SearchToolbar filters={filters} weekStart={today} />
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground" aria-live="polite"><strong className="text-foreground">{total}</strong> · wyniki z wolnym terminem</p>
          <Link href={searchHref(filters, "/mapa")} className="portal-press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-secondary px-4 text-sm font-semibold hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring">
            <MapIcon className="size-4" aria-hidden /> Na mapie
          </Link>
        </div>
      </div>
      {listings.length > 0 ? (
        <ul className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5">
          {listings.map((listing) => <li key={listing.slug} className="min-w-0"><ListingCard listing={listing} className="h-full" /></li>)}
        </ul>
      ) : <EmptyResults summary={summary} alternative={alternative} />}
    </PortalShell>
  );
}

function EmptyResults({ summary, alternative }: { readonly summary: string; readonly alternative?: Listing }) {
  const slot = alternative?.nextFree[0];
  return (
    <section className="mx-auto flex w-full max-w-md flex-col items-center gap-4 py-6 text-center" aria-labelledby="empty-heading">
      <span className="flex size-20 items-center justify-center rounded-full bg-secondary"><SearchX className="size-9 text-muted-foreground" aria-hidden /></span>
      <h2 id="empty-heading" className="mk-heading text-2xl">Brak wolnych terminów dla tych filtrów</h2>
      <p className="text-sm leading-relaxed text-muted-foreground wrap-anywhere">Nie znaleźliśmy terminu spełniającego warunki: {summary}. Zmień dzień, cenę lub typ obiektu.</p>
      {alternative && slot && <div className="flex w-full flex-col gap-2 rounded-xl border border-border p-4 text-left">
        <span className="text-xs font-semibold tracking-wide text-slot-free uppercase">Najbliższy wolny poza filtrami</span>
        <h3 className="mk-heading text-lg">{alternative.title}</h3>
        <p className="text-sm">{formatDateRange(slot.start, slot.end)}</p>
        <p className="text-sm text-muted-foreground">{formatPrice(slot.priceGrosze / 100)} za termin</p>
        <Button asChild variant="secondary" className="mt-1 h-12 w-full"><Link href={`/o/${alternative.slug}/rezerwuj?${new URLSearchParams({ start: slot.start })}`}>Wybierz ten termin</Link></Button>
      </div>}
      <Button asChild variant="outline" className={CTA_SECONDARY_CLASS}><Link href="/szukaj">Poluzuj filtry</Link></Button>
    </section>
  );
}
