import { Suspense } from "react";
import type { Metadata } from "next";
import { MapExplorer } from "@/components/portal/map/MapExplorer";
import { mapFilterLinks } from "@/components/portal/map/filters";
import { readSearchFilters, searchHref, searchSummary } from "@/components/portal/search/query";
import { searchListings } from "@/lib/portal";

export const metadata: Metadata = { title: "Mapa obiektów — Sport po dzwonku" };

export default function MapPage(props: PageProps<"/mapa">) {
  return (
    <main className="flex h-[calc(100dvh-var(--portal-nav-height)-var(--portal-header-height))] min-h-[28rem] flex-col">
      <h1 className="sr-only">Mapa obiektów sportowych</h1>
      <Suspense fallback={<div className="map-loading flex-1" aria-label="Wczytywanie mapy" />}>
        <MapContent {...props} />
      </Suspense>
    </main>
  );
}

async function MapContent({ searchParams }: PageProps<"/mapa">) {
  const filters = readSearchFilters(await searchParams);
  const { listings } = await searchListings(filters);
  return <MapExplorer listings={listings} filterLinks={mapFilterLinks(filters)} listHref={searchHref(filters)} summary={searchSummary(filters)} />;
}
