import { Suspense } from "react";
import { PortalLoading } from "../../_loading";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { StickyCta } from "@/components/portal/sticky-cta/StickyCta";
import { CTA_CLASS } from "@/components/portal/ui";
import { Button } from "@/components/ui/button";
import { getAvailability, getListing } from "@/lib/portal";

export default function ListingPage(props: PageProps<"/o/[slug]">) {
  return <Suspense fallback={<PortalLoading title="Obiekt" />}><ListingContent {...props} /></Suspense>;
}

async function ListingContent({ params }: PageProps<"/o/[slug]">) {
  const { slug } = await params;
  const [listing, days] = await Promise.all([getListing(slug), getAvailability(slug)]);
  if (!listing || !days) notFound();
  const next = listing.nextFree[0];
  return (
    <PortalShell header={<AppBar title="Obiekt" backHref="/szukaj" />} footer={
      <StickyCta>{next ? <Button asChild className={CTA_CLASS}><Link href={`/o/${slug}/rezerwuj?${new URLSearchParams({ start: next.start })}`}>Wybierz termin</Link></Button> : <Button disabled className={CTA_CLASS}>Brak wolnych terminów</Button>}</StickyCta>
    }>
      <h2 className="mk-heading text-[30px]">{listing.title}</h2>
      <p>{listing.facility.address}</p>
      <p>TODO(screen-agent): ogłoszenie i kalendarz. Dostępność na {days.length} dni.</p>
    </PortalShell>
  );
}
