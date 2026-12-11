import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { DisciplineIcon } from "@/components/portal/icons/DisciplineIcon";
import { ListingCard } from "@/components/portal/listing-card/ListingCard";
import { HomeMapHero } from "@/components/portal/map/HomeMapHero";
import { mapFilterLinks } from "@/components/portal/map/filters";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { StaffFooter } from "@/components/portal/staff-entry/StaffEntry";
import { SearchPanel } from "@/components/portal/search/SearchPanel";
import { ResultsSkeleton } from "@/components/portal/search/ResultsSkeleton";
import { DISCIPLINES, searchDates, searchHref, searchSummary } from "@/components/portal/search/query";
import { CHIP_CLASS, SECTION_TITLE_CLASS } from "@/components/portal/ui";
import { nearbyHeading } from "@/components/portal/home/time-of-day";
import { formatDay } from "@/lib/format";
import { searchListings } from "@/lib/portal";

export default function HomePage() {
  return <Suspense fallback={<HomeLoading />}><HomeContent /></Suspense>;
}

function HomeLoading() {
  return (
    <PortalShell tabPage className="max-w-5xl lg:max-w-6xl">
      <Skeleton className="h-72 w-full rounded-none sm:h-80 lg:h-[36rem] lg:rounded-3xl" />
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
  const today = catalog.today;
  const heading = nearbyHeading(catalog.nowMinutes);
  const dates = searchDates(today);
  const chips = [
    { label: "Dziś wieczorem", href: searchHref({ dateFrom: today, timeFrom: "17:00" }) },
    { label: "Jutro", href: searchHref({ dateFrom: dates[1] }) },
    { label: "Weekend", href: searchHref({ dateFrom: "weekend" }) },
    { label: "Orlik", href: "/szukaj?typ=Orlik" },
    { label: "Sala", href: "/szukaj?typ=Sala" },
  ];
  return (
    <PortalShell tabPage className="max-w-5xl gap-0 px-0 py-0 lg:max-w-6xl lg:px-6 lg:pt-6 lg:pb-4">
      <HomeMapHero listings={catalog.listings} filterLinks={mapFilterLinks({})} listHref="/szukaj" summary={searchSummary({})}>
        <h1 id="start-heading" className="mk-heading mb-4 text-[32px]">Czego szukasz?</h1>
        <SearchPanel weekStart={today} />
        <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Dostępność: {formatDay(`${dates[0]}T12:00:00Z`)} – {formatDay(`${dates[6]}T12:00:00Z`)}.</p>
      </HomeMapHero>

      <nav aria-label="Skróty wyszukiwania" className="mk-scroll-x flex gap-2 overflow-x-auto scroll-px-4 px-4 pt-4 pb-1 sm:mx-auto sm:w-full sm:max-w-xl lg:mx-0 lg:max-w-none lg:px-0 lg:pt-8">
        {chips.map((chip) => <Link key={chip.label} href={chip.href} className={CHIP_CLASS}>{chip.label}</Link>)}
      </nav>

      <section aria-labelledby="wolne-dzis" className="min-w-0 pt-7">
        <div className="mb-3 flex items-start justify-between gap-3 px-4 lg:px-0">
          <h2 id="wolne-dzis" className={SECTION_TITLE_CLASS}>{heading.title}</h2>
          <Link href="/szukaj?time_from=17%3A00" className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring" aria-label={heading.linkLabel}><ArrowUpRight className="size-5" aria-hidden /></Link>
        </div>
        {nearby.listings.length > 0 ? (
          <ul className="mk-scroll-x flex gap-4 overflow-x-auto scroll-px-4 px-4 pb-1 sm:grid sm:grid-cols-2 sm:gap-3 sm:overflow-visible lg:grid-cols-3 lg:gap-5 lg:px-0">
            {nearby.listings.slice(0, 6).map((listing) => <li key={listing.slug} className="w-[300px] max-w-[calc(100vw-32px)] min-w-0 shrink-0 sm:w-auto"><ListingCard listing={listing} className="h-full" /></li>)}
          </ul>
        ) : <p className="px-4 text-muted-foreground">Brak wolnych terminów wieczorem. <Link className="inline-flex min-h-11 items-center font-semibold text-foreground underline" href="/szukaj">Sprawdź inne godziny</Link></p>}
      </section>

      <section aria-labelledby="dyscypliny" className="flex flex-col gap-3 px-4 pt-8 pb-8 lg:px-0 lg:pt-12">
        <h2 id="dyscypliny" className={SECTION_TITLE_CLASS}>Dyscypliny</h2>
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {DISCIPLINES.map((discipline) => <li key={discipline} className="min-w-0">
            <Link href={`/szukaj?dyscyplina=${encodeURIComponent(discipline)}`} className="flex min-h-28 flex-col justify-between gap-4 rounded-xl bg-secondary p-3 hover:bg-accent lg:min-h-32 lg:p-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
              <DisciplineIcon discipline={discipline} className="size-6" />
              <span className="text-sm leading-tight font-semibold first-letter:uppercase">{discipline}</span>
            </Link>
          </li>)}
        </ul>
      </section>

      <StaffFooter className="mx-4 mb-6 lg:hidden" />
    </PortalShell>
  );
}
