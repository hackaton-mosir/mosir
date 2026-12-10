import { formatTime } from "../format";
import { addMinutes } from "./clock";
import { getFacility } from "./facilities";
import { LISTINGS } from "./listings";
import { S1_RESERVATION, S3_ALTERNATIVES } from "./reservations";
import { getWeekAvailability } from "./slots";

export function bookingHref(href: string, facilityId: string, start?: string, slots = 1): string {
  const params = new URLSearchParams({ obiekt: facilityId });
  if (start) params.set("start", start);
  if (slots > 1) params.set("sloty", String(slots));
  return `${href}?${params}`;
}

export function getBooking(facilityId: string | null, start: string | null, count: string | null) {
  const listing = LISTINGS.find((item) => item.facilityId === facilityId);
  if (!listing || !start) return S1_RESERVATION;

  const facility = getFacility(listing.facilityId);
  const slotCount = Number(count ?? 1);
  if (!Number.isInteger(slotCount) || slotCount < 1 || slotCount > facility.maxSlots) return S1_RESERVATION;

  const day = getWeekAvailability(facility.id).find(({ slots }) => slots.some((slot) => slot.start === start));
  const index = day?.slots.findIndex((slot) => slot.start === start) ?? -1;
  const slots = day?.slots.slice(index, index + slotCount);
  let end: string;
  let price: number;
  if (slots?.length === slotCount && slots.every((slot, position) =>
    slot.state === "free" && (position === 0 || slot.start === slots[position - 1].end))) {
    end = slots[slots.length - 1].end;
    price = slots.reduce((total, slot) => total + slot.price, 0);
  } else {
    const alternative = facility.id === "sala-husarska" && S3_ALTERNATIVES.find((slot) => slot.start === start);
    if (slotCount !== 1 || (!alternative && !listing.nextFree.includes(start))) return S1_RESERVATION;
    end = alternative ? alternative.end : addMinutes(start, facility.slotMinutes);
    price = alternative ? alternative.price : facility.priceFrom;
  }

  return {
    ...S1_RESERVATION,
    facilityId: facility.id, start, end, price,
    validFrom: addMinutes(start, -10),
    validTo: addMinutes(end, 5),
    entryPath: facility.type === "orlik" ? S1_RESERVATION.entryPath : ["Wejście główne", "Szatnia", facility.name],
  };
}

export function initialSlot(facilityId: string, day: ReturnType<typeof getWeekAvailability>[number]) {
  const preferred = LISTINGS.find((listing) => listing.facilityId === facilityId)?.nextFree[0];
  return day.slots.find((slot) => slot.start === preferred && slot.state === "free")
    ?? day.slots.find((slot) => slot.state === "free" && formatTime(slot.start) >= "18:00");
}
