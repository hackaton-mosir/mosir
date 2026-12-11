import { Suspense } from "react";
import { PortalLoading } from "../../../_loading";
import { notFound } from "next/navigation";
import { BookingForm } from "@/components/portal/booking/BookingForm";
import { BookingUnavailable } from "@/components/portal/booking/BookingUnavailable";
import { findAlternativeQuotes } from "@/lib/portal/alternatives";
import { findNearby, getAvailability, getListing, quote } from "@/lib/portal";

/** Errors that mean "this facility, this time" — another facility may well be free then. */
const NEARBY_ERRORS = new Set(["slot_taken", "school_time", "maintenance", "outside_operator_hours"]);

export default function BookingPage(props: PageProps<"/o/[slug]/rezerwuj">) {
  return <Suspense fallback={<PortalLoading title="Podsumowanie" />}><BookingContent {...props} /></Suspense>;
}

async function BookingContent({ params, searchParams }: PageProps<"/o/[slug]/rezerwuj">) {
  const { slug } = await params;
  const listing = await getListing(slug);
  if (!listing) notFound();
  const query = await searchParams;
  const start = typeof query.start === "string" ? query.start : "";
  const slots = query.slots === undefined ? 1 : typeof query.slots === "string" ? Number(query.slots) : NaN;
  const priced = await quote(slug, start, slots);
  if ("error" in priced) {
    const [days, nearby] = await Promise.all([
      getAvailability(slug),
      NEARBY_ERRORS.has(priced.error) ? findNearby(slug, start, slots) : [],
    ]);
    const alternatives = slots <= listing.facility.maxSlots
      ? findAlternativeQuotes(slug, days ?? [], slots, { excludedStart: start })
      : [];
    return <BookingUnavailable listing={listing} error={priced} alternatives={alternatives} nearby={"error" in nearby ? [] : nearby} />;
  }
  return <BookingForm key={`${slug}:${priced.start}:${priced.slots}`} listing={listing} quote={priced} idempotencyKey={crypto.randomUUID()} />;
}
