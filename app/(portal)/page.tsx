import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight, MapPin } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { BottomNav } from "@/components/portal/bottom-nav/BottomNav";
import { DisciplineIcon } from "@/components/portal/icons/DisciplineIcon";
import { ListingCard } from "@/components/portal/listing-card/ListingCard";
import { MockMap } from "@/components/portal/mock-map/MockMap";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { SearchPanel } from "@/components/portal/search/SearchPanel";
import { ResultsSkeleton } from "@/components/portal/search/ResultsSkeleton";
import { DISCIPLINES, searchDates, searchHref } from "@/components/portal/search/query";
import { CHIP_CLASS, SECTION_TITLE_CLASS } from "@/components/portal/ui";
import { formatDay } from "@/lib/format";
import { DEMO_WEEK_START, searchListings } from "@/lib/portal";

export default function HomePage() {
  return <Suspense fallback={<HomeLoading />}><HomeContent /></Suspense>;
}

function HomeLoading() {
  return (
    <PortalShell footer={<BottomNav />} className="max-w-5xl">
      <Skeleton className="h-56 w-full" />
      <h1 className="mk-heading text-[32px]">Czego szukasz?</h1>
      <Skeleton className="h-52 w-full" />
      <ResultsSkeleton />
    </PortalShell>
  );
}

async function HomeContent() {
  const [nearby, catalog] = await Promise.all([
    searchListings({ timeFrom: "17:00", sort: "nearest_free" }), searchListings(),
  ]);
  const dates = searchDates(DEMO_WEEK_START);
  const chips = [
    { label: "Dziś wieczorem", href: searchHref({ dateFrom: DEMO_WEEK_START, timeFrom: "17:00" }) },
    { label: "Jutro", href: searchHref({ dateFrom: dates[1] }) },
    { label: "Weekend", href: searchHref({ dateFrom: "weekend" }) },
    { label: "Orlik", href: "/szukaj?typ=Orlik" },
    { label: "Sala", href: "/szukaj?typ=Sala" },
  ];
  return (
    <PortalShell footer={<BottomNav />} className="max-w-5xl gap-0 px-0 py-0">
      <section aria-labelledby="start-heading">
        <div className="relative h-60 overflow-hidden sm:h-72 sm:rounded-b-2xl">
          <MockMap pins={catalog.listings.map(({ facility, title }) => ({ ...facility.mapPin, label: title }))} title="Poglądowa mapa obiektów sportowych w Lublinie" />
          <p className="absolute top-4 left-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-background px-4 text-sm font-semibold shadow-sm">
            <MapPin className="size-4" aria-hidden /> Sport po dzwonku · Lublin
          </p>
          <span className="absolute right-4 bottom-9 rounded bg-background/90 px-2 py-1 text-xs text-muted-foreground">Mapa poglądowa</span>
        </div>
        <div className="relative -mt-6 rounded-t-3xl bg-background px-4 pt-3 shadow-[0_-8px_24px_-12px_oklch(0_0_0/0.25)] sm:mx-auto sm:max-w-xl">
          <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border" aria-hidden />
          <h1 id="start-heading" className="mk-heading mb-4 text-[32px]">Czego szukasz?</h1>
          <SearchPanel weekStart={DEMO_WEEK_START} />
          <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Terminy demonstracyjne: {formatDay(`${dates[0]}T12:00:00Z`)} – {formatDay(`${dates[6]}T12:00:00Z`)}. Skróty „dziś” i „jutro” odnoszą się do tego tygodnia.</p>
        </div>
      </section>

      <nav aria-label="Skróty wyszukiwania" className="mk-scroll-x flex gap-2 overflow-x-auto px-4 pt-4 pb-1">
        {chips.map((chip) => <Link key={chip.label} href={chip.href} className={CHIP_CLASS}>{chip.label}</Link>)}
      </nav>

      <section aria-labelledby="wolne-dzis" className="min-w-0 pt-7">
        <div className="mb-3 flex items-start justify-between gap-3 px-4">
          <h2 id="wolne-dzis" className={SECTION_TITLE_CLASS}>Wolne dziś wieczorem w pobliżu</h2>
          <Link href="/szukaj?time_from=17%3A00" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring" aria-label="Zobacz wszystkie wolne terminy wieczorem"><ArrowUpRight className="size-5" aria-hidden /></Link>
        </div>
        {nearby.listings.length > 0 ? (
          <ul className="mk-scroll-x flex gap-3 overflow-x-auto px-4 pb-1 sm:grid sm:grid-cols-2 sm:overflow-visible lg:grid-cols-3">
            {nearby.listings.slice(0, 6).map((listing) => <li key={listing.slug} className="w-[300px] max-w-[calc(100vw-32px)] min-w-0 shrink-0 sm:w-auto"><ListingCard listing={listing} className="h-full" /></li>)}
          </ul>
        ) : <p className="px-4 text-muted-foreground">Brak wolnych terminów wieczorem. <Link className="inline-flex min-h-11 items-center font-semibold text-foreground underline" href="/szukaj">Sprawdź inne godziny</Link></p>}
      </section>

      <section aria-labelledby="dyscypliny" className="flex flex-col gap-3 px-4 pt-8 pb-8">
        <h2 id="dyscypliny" className={SECTION_TITLE_CLASS}>Dyscypliny</h2>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {DISCIPLINES.map((discipline) => <li key={discipline} className="min-w-0">
            <Link href={`/szukaj?dyscyplina=${encodeURIComponent(discipline)}`} className="flex min-h-28 flex-col justify-between gap-4 rounded-xl bg-secondary p-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              <DisciplineIcon discipline={discipline} className="size-6" />
              <span className="text-sm leading-tight font-semibold first-letter:uppercase">{discipline}</span>
            </Link>
          </li>)}
        </ul>
      </section>
    </PortalShell>
  );
}
