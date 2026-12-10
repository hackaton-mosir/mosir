import { Suspense } from "react";
import { PortalLoading } from "../../../_loading";
import { notFound } from "next/navigation";
import { AppBar } from "@/components/portal/app-bar/AppBar";
import { PortalShell } from "@/components/portal/portal-shell/PortalShell";
import { StickyCta } from "@/components/portal/sticky-cta/StickyCta";
import { CTA_CLASS } from "@/components/portal/ui";
import { Button } from "@/components/ui/button";
import { formatDateRange, formatPrice } from "@/lib/format";
import { getListing, quote } from "@/lib/portal";

export default function BookingPage(props: PageProps<"/o/[slug]/rezerwuj">) {
  return <Suspense fallback={<PortalLoading title="Podsumowanie" />}><BookingContent {...props} /></Suspense>;
}

async function BookingContent({ params, searchParams }: PageProps<"/o/[slug]/rezerwuj">) {
  const { slug } = await params;
  const listing = await getListing(slug);
  if (!listing) notFound();
  const query = await searchParams;
  const start = typeof query.start === "string" ? query.start : listing.nextFree[0]?.start ?? "";
  const slots = typeof query.slots === "string" ? Number(query.slots) : 1;
  const priced = await quote(slug, start, slots);
  return (
    <PortalShell header={<AppBar title="Podsumowanie" backHref={`/o/${slug}`} />} footer={
      <StickyCta><Button disabled className={CTA_CLASS}>Rezerwuj i zapłać</Button></StickyCta>
    }>
      <h2 className="mk-heading text-xl">{listing.title}</h2>
      {"error" in priced ? <p role="alert">{priced.message}</p> : <p>{formatDateRange(priced.start, priced.end)} · {formatPrice(priced.priceGrosze / 100)}</p>}
      <p>TODO(screen-agent): formularz e-mail i zgoda; wywołaj createReservationAction z lib/portal/actions.</p>
    </PortalShell>
  );
}
