import { Suspense } from "react";
import { PortalLoading } from "../../../_loading";
import { notFound } from "next/navigation";
import { ListingAvailability } from "@/components/portal/availability/ListingAvailability";
import { ListingHeader } from "@/components/portal/listing/ListingHeader";
import { RulesAccordion } from "@/components/portal/listing/RulesAccordion";
import { getAvailability, getListing } from "@/lib/portal";

export default function ListingPage(props: PageProps<"/o/[slug]">) {
  return <Suspense fallback={<PortalLoading tabPage title="Obiekt" />}><ListingContent {...props} /></Suspense>;
}

async function ListingContent({ params }: PageProps<"/o/[slug]">) {
  const { slug } = await params;
  const [listing, days] = await Promise.all([getListing(slug), getAvailability(slug)]);
  if (!listing || !days) notFound();
  return (
    <ListingAvailability key={slug} listing={listing} days={days} idempotencyKey={crypto.randomUUID()} introduction={<ListingHeader listing={listing} />}>
      <RulesAccordion listing={listing} />
    </ListingAvailability>
  );
}
