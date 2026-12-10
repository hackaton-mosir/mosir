"use client";

import { useSearchParams } from "next/navigation";

import { bookingHref, initialSlot } from "@/lib/mock/booking";
import { LISTINGS } from "@/lib/mock/listings";
import { getFacility } from "@/lib/mock/facilities";
import { getWeekAvailability } from "@/lib/mock/slots";
import { AvailabilityPicker } from "../availability/AvailabilityPicker";
import { ListingHeader } from "../listing-detail/ListingHeader";
import { ModeSwitch } from "../listing-detail/ModeSwitch";
import { RulesAccordion } from "../listing-detail/RulesAccordion";
import { SlotLegend } from "../listing-detail/SlotLegend";
import { screenHref, type ScreenProps } from "../variant";

export function ListingScreen({ variant }: ScreenProps) {
  const id = useSearchParams().get("obiekt");
  const facility = getFacility(LISTINGS.find((listing) => listing.facilityId === id)?.facilityId ?? "orlik-husarska");
  const days = getWeekAvailability(facility.id);
  const selected = initialSlot(facility.id, days[0]);
  return (
    <main className="flex min-h-full flex-col">
      <ListingHeader variant={variant} facility={facility} backHref={screenHref(variant, "wyniki")} />
      <div className="h-6" />
      <ModeSwitch mode="once" onceHref={bookingHref(screenHref(variant, "ogloszenie"), facility.id)} weeklyHref={screenHref(variant, "seria")} />
      <div className="h-5" />
      <AvailabilityPicker
        key={facility.id}
        facilityId={facility.id}
        slotMinutes={facility.slotMinutes}
        days={days}
        maxSlots={facility.maxSlots}
        initialSelected={selected ? [selected.id] : []}
        reserveHref={screenHref(variant, "podsumowanie")}
        legend={<SlotLegend />}
      >
        <RulesAccordion />
      </AvailabilityPicker>
    </main>
  );
}
