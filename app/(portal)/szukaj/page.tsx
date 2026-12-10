import { Suspense } from "react";
import { PortalLoading } from "../_loading";
import Link from "next/link";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { BottomNav } from "@/components/portal/bottom-nav/BottomNav";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { searchListings, type SearchFilters } from "@/lib/portal";

export default function SearchPage(props: PageProps<"/szukaj">) {
  return <Suspense fallback={<PortalLoading title="Szukaj" />}><SearchContent {...props} /></Suspense>;
}

async function SearchContent({ searchParams }: PageProps<"/szukaj">) {
  const params = await searchParams;
  const single = (key: string) => typeof params[key] === "string" ? params[key] as string : undefined;
  const sort = single("sort");
  const filters: SearchFilters = {
    query: single("q"), dateFrom: single("date_from"), timeFrom: single("time_from"),
    type: single("type"), discipline: single("discipline"),
    distanceKm: single("distance_km") ? Number(single("distance_km")) : undefined,
    priceMax: single("price_max") ? Number(single("price_max")) : undefined,
    sort: sort === "cheapest" || sort === "earliest" ? sort : "nearest_free",
  };
  const { listings, total } = await searchListings(filters);
  return (
    <PortalShell header={<AppBar title="Szukaj" backHref="/" />} footer={<BottomNav />}>
      <h2 className="mk-heading text-xl">Wolne terminy</h2>
      <p>TODO(screen-agent): filtry i lista wyników. Znaleziono: {total}.</p>
      {listings.map((listing) => <Link className="flex min-h-11 items-center underline" key={listing.slug} href={`/o/${listing.slug}`}>{listing.title}</Link>)}
    </PortalShell>
  );
}
