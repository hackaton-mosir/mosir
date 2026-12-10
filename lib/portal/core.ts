import { randomBytes } from "node:crypto";

import { warsawParts } from "../format";
import { addMinutes } from "../mock/clock";
import { FACILITIES, FACILITY_TYPE_LABEL, getSchool } from "../mock/facilities";
import { LISTINGS } from "../mock/listings";
import { EXPIRED_RESERVATION, HELD_RESERVATION, S1_RESERVATION, S3_RESERVATION } from "../mock/reservations";
import { findListings } from "../mock/search";
import { getWeekAvailability, WEEK_START } from "../mock/slots";
import { generatePin } from "./pin";
import type { CreateReservationInput, DayAvailability, Listing, PortalError, PortalErrorCode, Quote, Reservation, Result, SearchFilters, SearchResult, Slot } from "./types";

export const PAYMENT_HOLD_MINUTES = 15;
/** Rezerwacja najpóźniej tyle minut przed startem (plan: booking.lead_time). */
export const LEAD_MINUTES = 30;
export const DEMO_WEEK_START = WEEK_START;
export type Clock = () => number;
export type PortalStore = Map<string, Reservation>;

const MESSAGES: Record<PortalErrorCode, string> = {
  not_found: "Nie znaleziono obiektu lub rezerwacji.",
  slot_taken: "Ten termin jest już zajęty. Wybierz inny.",
  invalid_email: "Podaj prawidłowy adres e-mail.",
  consent_required: "Zaakceptuj regulamin rezerwacji.",
  too_many_slots: "Wybierz dozwoloną liczbę sąsiednich slotów.",
  not_aligned: "Wybierz godzinę rozpoczęcia z kalendarza.",
  school_time: "Ten termin jest zarezerwowany dla szkoły.",
  maintenance: "Obiekt jest w tym terminie zamknięty przez operatora.",
  outside_operator_hours: "Obiekt jest w tym terminie zamknięty.",
  too_soon: `Na ten termin jest już za późno. Rezerwacja najpóźniej ${LEAD_MINUTES} min przed startem.`,
  hold_expired: "Czas na płatność minął. Termin wrócił do puli.",
  wrong_status: "Ta rezerwacja nie oczekuje na płatność.",
};

function error(code: PortalErrorCode, field?: string): PortalError {
  return { error: code, message: MESSAGES[code], details: field ? { [field]: MESSAGES[code] } : {} };
}

/** Half-open intervals: touching endpoints do not overlap. */
export function overlaps(a: Pick<Slot, "start" | "end">, b: Pick<Slot, "start" | "end">): boolean {
  return Date.parse(a.start) < Date.parse(b.end) && Date.parse(b.start) < Date.parse(a.end);
}

/** Demo bookings keep the mock's December dates; only the held deadline uses the live clock. */
export function createPortalStore(now: number): PortalStore {
  const toReservation = (seed: typeof S1_RESERVATION, token = seed.token): Reservation => ({
    ...seed,
    token,
    slug: FACILITIES.find((f) => f.id === seed.facilityId)!.slug,
    start: new Date(seed.start).toISOString(), end: new Date(seed.end).toISOString(),
    slots: 1, priceGrosze: Math.round(seed.price * 100),
    holdExpiresAt: new Date(now - 1).toISOString(),
    paymentStatus: seed.status === "confirmed" ? "paid" : seed.status === "expired" ? "expired" : "pending",
    validFrom: seed.status === "confirmed" ? new Date(seed.validFrom).toISOString() : "",
    validTo: seed.status === "confirmed" ? new Date(seed.validTo).toISOString() : "",
  });
  const confirmed = toReservation(S1_RESERVATION);
  // Distinct tokens and intervals: the old mock aliases all pointed at S1.
  const held: Reservation = {
    ...toReservation(HELD_RESERVATION, "h8L4-1200"), id: "res-held",
    start: addMinutes(S1_RESERVATION.start, 120), end: addMinutes(S1_RESERVATION.end, 120),
    holdExpiresAt: new Date(now + PAYMENT_HOLD_MINUTES * 60_000).toISOString(),
  };
  const expired = { ...toReservation(EXPIRED_RESERVATION, "e2X6-0000"), id: "res-expired" };
  const conflict = toReservation(S3_RESERVATION);
  const cancelled: Reservation = { ...expired, id: "res-cancelled", token: "c5N1-0000", status: "cancelled", paymentStatus: "refunded" };
  return new Map([confirmed, held, expired, conflict, cancelled].map((r) => [r.token, r]));
}

/**
 * One synchronous transaction per mutation: no await between collision check and insert.
 * This adapter is atomic within one Node process. A database adapter must use an
 * exclusion constraint/transaction for the same guarantee across processes.
 */
export function createPortal({ now = Date.now, store = createPortalStore(now()) }: { now?: Clock; store?: PortalStore } = {}) {
  function expire(): void {
    const at = now();
    for (const [token, r] of store) {
      if (r.status === "held" && Date.parse(r.holdExpiresAt) <= at) {
        store.set(token, { ...r, status: "expired", paymentStatus: "expired", pin: "", validFrom: "", validTo: "" });
      }
    }
  }

  function getAvailability(slug: string): readonly DayAvailability[] | null {
    const facility = FACILITIES.find((f) => f.slug === slug);
    if (!facility) return null;
    expire();
    const bookings = [...store.values()].filter((r) => r.facilityId === facility.id && (r.status === "held" || r.status === "confirmed"));
    return getWeekAvailability(facility.id).map((day) => ({
      date: day.date,
      slots: day.slots.map((original): Slot => {
        const slot = { ...original, priceGrosze: Math.round(original.price * 100) };
        // The mock has a frozen clock. Only temporal states are recomputed here;
        // school, closed and pre-existing taken slots retain their authority.
        const state = slot.state === "too_soon" ? "free" : slot.state;
        if (state === "school" || state === "maintenance" || state === "closed") return { ...slot, state };
        if (Date.parse(slot.start) < now() + LEAD_MINUTES * 60_000) return { ...slot, state: "too_soon" };
        return { ...slot, state: state === "taken" || bookings.some((r) => overlaps(r, slot)) ? "taken" : "free" };
      }),
    }));
  }

  function listingFor(facilityId: string, starts?: readonly string[]): Listing | null {
    const facility = FACILITIES.find((f) => f.id === facilityId);
    const listing = LISTINGS.find((l) => l.facilityId === facilityId);
    if (!facility || !listing) return null;
    const slots = getAvailability(facility.slug)!.flatMap((d) => d.slots).filter((s) => s.state === "free");
    return {
      slug: facility.slug, facilityId, title: listing.title,
      facility: structuredClone(facility), school: structuredClone(getSchool(facility.schoolId)),
      typeLabel: FACILITY_TYPE_LABEL[facility.type], priceFromGrosze: Math.round(facility.priceFrom * 100),
      nextFree: starts ? starts.flatMap((start) => slots.filter((s) => s.start === start)).slice(0, 3) : slots.slice(0, 3),
    };
  }

  function getListing(slug: string): Listing | null {
    const facility = FACILITIES.find((f) => f.slug === slug);
    return facility ? listingFor(facility.id) : null;
  }

  function searchListings(filters: SearchFilters = {}): SearchResult {
    const typeLabels: Record<string, string> = { orlik: "Orlik", sala: "Sala", basen: "Basen" };
    const order = { nearest_free: "najblizej", cheapest: "najtaniej", earliest: "najwczesniej" }[filters.sort ?? "nearest_free"];
    const results = findListings({
      query: filters.query ?? "", date: filters.dateFrom ?? WEEK_START, time: filters.timeFrom ?? "00:00",
      price: filters.priceMax === undefined ? "" : String(filters.priceMax),
      distance: filters.distanceKm === undefined ? "" : String(filters.distanceKm),
      type: typeLabels[filters.type ?? ""] ?? filters.type ?? "",
      discipline: filters.discipline ?? "", amenities: filters.amenities ?? [],
    }, order, (id) => getAvailability(FACILITIES.find((f) => f.id === id)!.slug)!);
    const page = Number.isInteger(filters.page) && filters.page! > 0 ? filters.page! : 1;
    return { listings: results.slice((page - 1) * 20, page * 20).map((l) => listingFor(l.facilityId, l.nextFree)!), total: results.length };
  }

  function quote(slug: string, start: string, slots: number): Result<Quote> {
    const facility = FACILITIES.find((f) => f.slug === slug);
    if (!facility) return error("not_found");
    if (!Number.isInteger(slots) || slots < 1 || slots > facility.maxSlots) return error("too_many_slots", "slots");
    if (typeof start !== "string" || !/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(start) || !Number.isFinite(Date.parse(start))) return error("not_aligned", "start");
    const iso = new Date(start).toISOString();
    const local = warsawParts(iso);
    if (local.weekday >= 1 && local.weekday <= 5 && local.hour >= 8 && local.hour < 15) return error("school_time", "start");
    const day = getAvailability(slug)!.find((d) => d.slots.some((s) => s.start === iso));
    if (!day) return error("not_aligned", "start");
    const index = day.slots.findIndex((s) => s.start === iso);
    const selected = day.slots.slice(index, index + slots);
    if (selected.length !== slots || selected.some((s, i) => i > 0 && s.start !== selected[i - 1].end)) return error("outside_operator_hours", "start");
    if (selected.some((s) => s.state === "school")) return error("school_time", "start");
    if (selected.some((s) => s.state === "maintenance")) return error("maintenance", "start");
    if (selected.some((s) => s.state === "closed")) return error("outside_operator_hours", "start");
    if (selected.some((s) => s.state === "too_soon")) return error("too_soon", "start");
    if (selected.some((s) => s.state === "taken")) return error("slot_taken", "start");
    return { slug, start: iso, end: selected[selected.length - 1].end, slots, priceGrosze: selected.reduce((sum, s) => sum + s.priceGrosze, 0) };
  }

  function createReservation(input: CreateReservationInput): Result<{ token: string }> {
    if (typeof input?.email !== "string" || input.email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) return error("invalid_email", "email");
    if (input.consent !== true) return error("consent_required", "consent");
    const priced = quote(input.slug, input.start, input.slots);
    if ("error" in priced) return priced;
    const facility = FACILITIES.find((f) => f.slug === input.slug)!;
    const token = randomBytes(32).toString("base64url");
    const reservation: Reservation = {
      ...priced, id: randomBytes(16).toString("hex"), token, facilityId: facility.id,
      status: "held", email: input.email.trim(), holdExpiresAt: new Date(now() + PAYMENT_HOLD_MINUTES * 60_000).toISOString(),
      pin: "", validFrom: "", validTo: "", paymentStatus: "pending",
      entryPath: facility.type === "orlik" ? S1_RESERVATION.entryPath : ["Wejście główne — wpisz PIN", "Szatnia", facility.name],
    };
    store.set(token, reservation);
    return { token };
  }

  function getReservation(token: string): Reservation | null {
    expire();
    const reservation = store.get(token);
    return reservation ? structuredClone(reservation) : null;
  }

  function payment(token: string, paid: boolean): Result<Reservation> {
    const r = getReservation(token);
    if (!r) return error("not_found");
    if (r.status === "expired") return error("hold_expired");
    if (r.status === "confirmed") return r; // Retries keep the same PIN.
    if (r.status !== "held") return error("wrong_status");
    const pinLength = FACILITIES.find((f) => f.id === r.facilityId)!.pinLength;
    const next: Reservation = paid ? {
      ...r, status: "confirmed", paymentStatus: "paid", pin: generatePin(pinLength),
      validFrom: addMinutes(r.start, -10), validTo: addMinutes(r.end, 5),
    } : { ...r, paymentStatus: "failed" };
    store.set(token, next);
    return structuredClone(next);
  }

  return { searchListings, getListing, getAvailability, quote, createReservation, getReservation,
    payReservation: (token: string) => payment(token, true), rejectPayment: (token: string) => payment(token, false) };
}

export type Portal = ReturnType<typeof createPortal>;
