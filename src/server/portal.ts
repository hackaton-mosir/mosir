import "server-only";
import { PIN_LENGTH, PIN_LENGTH_SETTING } from "@/src/contracts/access";
import { isNull } from "drizzle-orm";
import { facility } from "@/src/db/schema";
import { z } from "zod";
import { bootstrap } from "@/src/composition";
import { withCtx, type Ctx } from "@/src/core/ctx";
import { db } from "@/src/core/db";
import { DomainError } from "@/src/core/errors";
import { addMinutes, instantToLocal } from "@/src/core/time";
import { getFacilityBySlug } from "@/src/modules/plans";
import type { PriceTable } from "@/src/modules/settings";
import { freeSlots, type DaySlots } from "@/src/modules/calendar";
import { hold, manageView, cancel, rebook, refundOccurrence, seriesPreview, expireDue } from "@/src/modules/booking";
import { createPaymentSession } from "@/src/modules/payments";
import type { SeriesPreviewRequest } from "@/src/contracts/api/facilities";
import { CreateReservationRequestSchema } from "@/src/contracts/api/reservations";
import { distanceKm, locationFor } from "@/lib/portal/location";
import { findNearbyAlternatives, NEARBY_LIMIT, NEARBY_RADIUS_KM, type NearbyAlternative, type NearbyCandidate } from "@/lib/portal/nearby";
import { loadCatalog, type Catalog, type CatalogEntry } from "./catalog";
import { slotModel, reservationModel, portalError } from "@/lib/portal/core";
import type { CreateReservationInput, Listing, SearchFilters, Slot, Result, Quote } from "@/lib/portal/types";

export { facilityCatalog } from "./catalog-cache";

const TYPE_LABEL = { orlik: "Orlik", sala: "Sala", basen: "Basen" } as const;

function run<T>(fn: (ctx: Ctx) => Promise<T>): Promise<T> { bootstrap(); return withCtx({}, fn); }
async function result<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try { return await fn(); } catch (error) { if (error instanceof DomainError) return portalError(error.code); throw error; }
}
async function listing(ctx: Ctx, entry: CatalogEntry, availability?: DaySlots[]): Promise<Listing> {
  const { record, settings: values } = entry;
  const { model: m } = record;
  const today = instantToLocal(ctx.now).date;
  const days = availability ?? await freeSlots(ctx, record.id, today, 7);
  const prices = ((values[m.pricing.settingKey] ?? []) as PriceTable).map(p => Math.round(p.price_per_hour * m.booking.slotMinutes / 60));
  const price = prices.length ? Math.min(...prices) : 0;
  const location = locationFor(record.slug, record.coords);
  const { district } = location;
  return { slug: record.slug, facilityId: record.id, title: m.name, typeLabel: TYPE_LABEL[m.type],
    today, description: m.description, bookingTypes: m.booking.types, cancelUntilHours: m.booking.cancelUntilHours,
    accessBeforeMinutes: m.access.valid.beforeMinutes, accessAfterMinutes: m.access.valid.afterMinutes,
    holdMinutes: m.booking.holdSettingKey ? Number(values[m.booking.holdSettingKey]) : m.booking.holdMinutes,
    school: { id: record.schoolId, name: entry.schoolName ?? m.school, district }, priceFromGrosze: price,
    facility: { id: record.id, slug: record.slug, name: m.name, type: m.type, schoolId: record.schoolId, address: m.address,
      ...location, slotMinutes: m.booking.slotMinutes, maxSlots: m.booking.maxSlots, priceFrom: price / 100,
      disciplines: m.disciplines as Listing["facility"]["disciplines"], amenities: m.amenities, photoHue: m.photoHue, pinLength: Number(values[PIN_LENGTH_SETTING] ?? m.settings[PIN_LENGTH_SETTING]?.default ?? PIN_LENGTH.default) },
    nextFree: days.flatMap(d => d.slots).filter(s => s.state === "free").slice(0, 3).map(s => slotModel({ ...s, start: s.start.toISOString(), end: s.end.toISOString() })) };
}
/** `catalog` may come from a cache; free slots are always read live. */
export async function searchListings(filters: SearchFilters = {}, catalog?: Catalog) {
  return run(async ctx => {
    const { date: today, minutes: nowMinutes } = instantToLocal(ctx.now);
    const found: Listing[] = [];
    const active = new Set((await ctx.tx.select({ id: facility.id }).from(facility).where(isNull(facility.disabledAt))).map(row => row.id));
    for (const entry of catalog ?? await loadCatalog(ctx.tx)) {
      if (!active.has(entry.record.id)) continue;
      const days = await freeSlots(ctx, entry.record.id, filters.dateFrom && filters.dateFrom !== "weekend" && filters.dateFrom > today ? filters.dateFrom : today, 7);
      const item = await listing(ctx, entry, days);
      const f = item.facility;
      if (filters.query && !`${item.title} ${item.school.name} ${f.address} ${f.district} ${f.disciplines.join(" ")}`.toLocaleLowerCase("pl").includes(filters.query.toLocaleLowerCase("pl"))) continue;
      if (filters.distanceKm !== undefined && f.distanceKm > filters.distanceKm) continue;
      if (filters.type && f.type !== filters.type.toLowerCase()) continue;
      if (filters.discipline && !f.disciplines.includes(filters.discipline as typeof f.disciplines[number])) continue;
      if (filters.amenities?.some(a => !f.amenities.includes(a))) continue;
      const free = days.flatMap(day => day.slots).filter(s => {
        const local = instantToLocal(s.start);
        return s.state === "free" && (filters.dateFrom !== "weekend" || local.weekday >= 6) && (!filters.timeFrom || local.time >= filters.timeFrom)
          && (filters.priceMax === undefined || (s.amount ?? 0) * 60 / f.slotMinutes <= filters.priceMax * 100);
      }).map(s => slotModel({ ...s, start: s.start.toISOString(), end: s.end.toISOString() }));
      if (free.length) found.push({ ...item, nextFree: free.slice(0, 3) });
    }
    found.sort((a, b) => (filters.sort === "cheapest" ? a.priceFromGrosze / a.facility.slotMinutes - b.priceFromGrosze / b.facility.slotMinutes : filters.sort !== "earliest" ? a.facility.distanceKm - b.facility.distanceKm : 0) || a.nextFree[0].start.localeCompare(b.nextFree[0].start));
    const page = Math.max(1, filters.page ?? 1);
    return { listings: found.slice((page - 1) * 20, page * 20), total: found.length, today, nowMinutes };
  });
}
export async function getListing(slug: string, catalog?: Catalog) {
  return run(async ctx => {
    const entry = (catalog ?? await loadCatalog(ctx.tx)).find(item => item.record.slug === slug);
    const current = entry && await getFacilityBySlug(ctx.tx, slug);
    return entry && current && !current.disabledAt ? listing(ctx, entry) : null;
  });
}
export async function getAvailability(slug: string) {
  return run(async ctx => {
    const r = await getFacilityBySlug(ctx.tx, slug); if (!r || r.disabledAt) return null;
    return (await freeSlots(ctx, r.id, instantToLocal(ctx.now).date, 7)).map(day => ({ date: day.date,
      slots: day.slots.map(s => slotModel({ ...s, start: s.start.toISOString(), end: s.end.toISOString() })) }));
  });
}
export async function quote(slug: string, start: string, slots: number): Promise<Result<Quote>> {
  return result(() => run(async ctx => {
    const r = await getFacilityBySlug(ctx.tx, slug); if (!r || r.disabledAt) throw new DomainError("not_found");
    if (!Number.isInteger(slots) || slots < 1 || slots > r.model.booking.maxSlots) throw new DomainError("too_many_slots");
    if (!z.iso.datetime().safeParse(start).success) throw new DomainError("not_aligned");
    const date = instantToLocal(new Date(start)).date;
    const candidates = (await freeSlots(ctx, r.id, date, 2)).flatMap(d => d.slots);
    const chosen: Slot[] = [];
    for (let i = 0; i < slots; i++) {
      const at = addMinutes(new Date(start), i * r.model.booking.slotMinutes);
      const s = candidates.find(s => +s.start === +at);
      if (!s) throw new DomainError("outside_operator_hours");
      if (s.state !== "free") throw new DomainError(({ taken: "slot_taken", school: "school_time", closed: "outside_operator_hours", maintenance: "maintenance", too_soon: "too_soon" } as const)[s.state]);
      chosen.push(slotModel({ ...s, start: s.start.toISOString(), end: s.end.toISOString() }));
    }
    return { slug, start: chosen[0].start, end: chosen.at(-1)!.end, slots, priceGrosze: chosen.reduce((n, s) => n + s.priceGrosze, 0) };
  }));
}
/** Bounds live calendar reads per request: only the nearest facilities of the same kind are checked. */
const NEARBY_CHECKED = NEARBY_LIMIT * 3;
/** Same kind of facility, free for the whole `[start, start + slots)` the user wanted, nearest to the facility they picked. */
export async function findNearby(slug: string, start: string, slots: number, catalog?: Catalog): Promise<Result<readonly NearbyAlternative[]>> {
  return result(() => run(async ctx => {
    if (!z.iso.datetime().safeParse(start).success) throw new DomainError("not_aligned");
    const entries = catalog ?? await loadCatalog(ctx.tx);
    const active = new Set((await ctx.tx.select({ id: facility.id }).from(facility).where(isNull(facility.disabledAt))).map(row => row.id));
    const origin = entries.find(entry => entry.record.slug === slug && active.has(entry.record.id));
    if (!origin) throw new DomainError("not_found");
    const { model } = origin.record;
    if (!Number.isInteger(slots) || slots < 1 || slots > model.booking.maxSlots) throw new DomainError("too_many_slots");
    const interval = { start: new Date(start).toISOString(), end: addMinutes(new Date(start), slots * model.booking.slotMinutes).toISOString() };
    const date = instantToLocal(new Date(start)).date;
    const here = locationFor(slug, origin.record.coords).coords;
    const nearest = entries
      .filter(entry => entry !== origin && active.has(entry.record.id) && entry.record.model.type === model.type)
      .map(entry => ({ entry, location: locationFor(entry.record.slug, entry.record.coords) }))
      .map(item => ({ ...item, km: Math.round(distanceKm(here, item.location.coords) * 10) / 10 }))
      .filter(item => item.km <= NEARBY_RADIUS_KM)
      .sort((a, b) => a.km - b.km)
      .slice(0, NEARBY_CHECKED);
    const candidates: NearbyCandidate[] = [];
    for (const { entry, location, km } of nearest) {
      const m = entry.record.model;
      const days = await freeSlots(ctx, entry.record.id, date, 1);
      candidates.push({ slug: entry.record.slug, title: m.name, schoolName: entry.schoolName ?? m.school, district: location.district,
        typeLabel: TYPE_LABEL[m.type], distanceKm: km, maxSlots: m.booking.maxSlots,
        slots: days.flatMap(day => day.slots).map(s => slotModel({ ...s, start: s.start.toISOString(), end: s.end.toISOString() })) });
    }
    return findNearbyAlternatives(candidates, interval);
  }));
}
export async function createReservation(input: CreateReservationInput) {
  return result(async () => {
    if (!z.email().safeParse(input.email?.trim()).success) throw new DomainError("invalid_email");
    if (input.consent !== true) throw new DomainError("terms_required");
    const raw = { facilitySlug: input.slug, email: input.email.trim(), termsAccepted: true,
      ...(input.series ? { ...input.series, type: "recurring" } : { type: "single", start: input.start, slots: input.slots }) };
    const parsed = CreateReservationRequestSchema.safeParse(raw);
    if (!parsed.success) throw new DomainError("validation_failed");
    const held = await run(ctx => hold(ctx, parsed.data, { idempotencyKey: input.idempotencyKey }));
    // The transaction has committed before creating an external gateway session.
    const payment = await createPaymentSession(db, held.reservationId, { returnUrl: held.manageUrl });
    return { token: held.manageUrl.slice(3), paymentUrl: payment?.paymentUrl ?? held.manageUrl };
  });
}
export async function getReservation(token: string) {
  try { return await run(async ctx => {
    const view = await manageView(ctx, token);
    // Lazy expiry ensures the portal remains correct if the worker has not run yet.
    if (view.reservation.status === "held" && view.reservation.holdExpiresAt! <= view.serverNow) await expireDue(ctx);
    const current = await manageView(ctx, token);
    const r = await getFacilityBySlug(ctx.tx, current.reservation.facility.slug); if (!r) return null;
    return reservationModel(current, token, r.id, r.model.booking.slotMinutes);
  }); } catch (error) { if (error instanceof DomainError && ["not_found", "manage_link_expired"].includes(error.code)) return null; throw error; }
}
export async function payReservation(token: string) {
  return result(async () => {
    const r = await getReservation(token); if (!r) throw new DomainError("not_found");
    if (!r.actions.pay) throw new DomainError(r.status === "expired" ? "hold_expired" : "wrong_status");
    const payment = await createPaymentSession(db, r.id, { returnUrl: `/r/${token}` });
    return { paymentUrl: payment?.paymentUrl ?? `/r/${token}` };
  });
}
export async function cancelReservation(token: string) { return result(() => run(ctx => cancel(ctx, token))); }
export async function previewSeries(slug: string, request: SeriesPreviewRequest) { return result(() => run(ctx => seriesPreview(ctx, slug, request))); }
export async function rebookReservation(token: string, occurrenceId: string, start: string) {
  if (!z.iso.datetime().safeParse(start).success) return portalError("validation_failed");
  return result(() => run(ctx => rebook(ctx, token, occurrenceId, start)));
}
export async function refundReservationOccurrence(token: string, occurrenceId: string) { return result(() => run(ctx => refundOccurrence(ctx, token, occurrenceId))); }
