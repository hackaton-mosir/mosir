import { Suspense } from "react";
import { PortalLoading } from "./_loading";
import Link from "next/link";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { BottomNav } from "@/components/portal/bottom-nav/BottomNav";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { searchListings } from "@/lib/portal";

export default function HomePage() {
  return <Suspense fallback={<PortalLoading title="Sport po dzwonku" />}><HomeContent /></Suspense>;
}

async function HomeContent() {
  const { listings, total } = await searchListings({ timeFrom: "17:00" });
  return (
    <PortalShell header={<AppBar title="Sport po dzwonku" />} footer={<BottomNav />}>
      <h2 className="mk-heading text-[32px]">Sport po lekcjach</h2>
      <p>TODO(screen-agent): wyszukiwarka i polecane obiekty. Dostępnych ogłoszeń: {total}.</p>
      {listings.map((listing) => <Link className="flex min-h-11 items-center underline" key={listing.slug} href={`/o/${listing.slug}`}>{listing.title}</Link>)}
    </PortalShell>
  );
}
