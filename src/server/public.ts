import { eq } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { db } from "@/src/core/db";
import { DomainError } from "@/src/core/errors";
import { instantToLocal } from "@/src/core/time";
import type { FacilitiesQuery, FacilityCard, FacilityDetail, CreateReservationRequest } from "@/src/contracts/api";
import { IdempotencyKeySchema } from "@/src/contracts/api";
import { school } from "@/src/db/schema";
import { hold } from "@/src/modules/booking";
import { freeSlots } from "@/src/modules/calendar";
import { getFacilityBySlug, listFacilities, type FacilityRecord } from "@/src/modules/plans";
import { getSettingValues, priceTableSchema } from "@/src/modules/settings";
import { createPaymentSession } from "@/src/modules/payments";
import { clientIp, rateLimit, withRequestCtx } from "./http";
import { slotDto } from "./serialize";

// Presentation coordinates for the schematic pilot map; business data comes from published plans.
const mapPins: Record<string, { x: number; y: number }> = {
  "orlik-husarska": { x: 58, y: 42 }, "orlik-krasnicka": { x: 30, y: 60 },
  "sala-husarska": { x: 62, y: 46 }, "sala-rury": { x: 24, y: 72 }, "basen-rury": { x: 20, y: 76 },
};
const schoolDistricts: Record<string, string> = { "sp-31": "Czechów", "lo-9": "Rury" };

export async function publicFacility(ctx: Ctx, slug: string): Promise<FacilityRecord> {
  const record = await getFacilityBySlug(ctx.tx, slug);
  if (!record || record.disabledAt) throw new DomainError("not_found");
  return record;
}

async function facilityCard(ctx: Ctx, record: FacilityRecord, date?: string): Promise<FacilityCard> {
  const { model } = record;
  const [owner] = await ctx.tx.select().from(school).where(eq(school.id, record.schoolId));
  if (!owner) throw new DomainError("not_found");
  const values = await getSettingValues(ctx.tx, record.id);
  const prices = priceTableSchema.safeParse(values[model.pricing.settingKey] ?? model.settings[model.pricing.settingKey]?.default);
  const bookable = model.type !== "basen" && model.booking.types.length > 0 && prices.success && prices.data.length > 0;
  const today = instantToLocal(ctx.now, model.timezone).date;
  const from = date && date > today ? date : today;
  const days = bookable ? await freeSlots(ctx, record.id, from, date ? 1 : 7) : [];
  const district = schoolDistricts[owner.slug] ?? "Lublin";
  return {
    slug: record.slug, name: model.name, type: model.type,
    school: { name: owner.name, district }, address: model.address, district,
    disciplines: model.disciplines, amenities: model.amenities, photoHue: model.photoHue,
    priceFromPerHour: prices.success && prices.data.length ? Math.min(...prices.data.map((row) => row.price_per_hour)) : 0,
    slotMinutes: model.booking.slotMinutes, maxSlots: model.booking.maxSlots, bookable,
    nextFree: days.flatMap((day) => day.slots).filter((slot) => slot.state === "free" && slot.start >= ctx.now).slice(0, 3).map(slotDto),
  };
}

export async function facilitiesView(ctx: Ctx, query: FacilitiesQuery) {
  const records = (await listFacilities(ctx.tx)).filter((record) => !record.disabledAt && (!query.type || record.model.type === query.type));
  const items: FacilityCard[] = [];
  // A transaction owns one pg connection; execute its queries sequentially.
  for (const record of records) items.push(await facilityCard(ctx, record, query.date));
  return { items };
}

export async function facilityView(ctx: Ctx, slug: string): Promise<FacilityDetail> {
  const record = await publicFacility(ctx, slug);
  const { model } = record;
  const values = await getSettingValues(ctx.tx, record.id);
  return {
    ...await facilityCard(ctx, record), description: model.description,
    mapPin: mapPins[record.slug] ?? { x: 50, y: 50 },
    entryPath: model.access.paths.find((path) => path.name === model.access.path)?.label ?? [],
    bookingTypes: model.booking.types, leadMinutes: model.booking.leadMinutes,
    horizonDays: model.booking.horizonDays, seriesHorizonDays: model.booking.recurring.horizonDays,
    holdMinutes: model.booking.holdSettingKey ? Number(values[model.booking.holdSettingKey] ?? model.booking.holdMinutes) : model.booking.holdMinutes,
  };
}

export async function createReservation(req: Request, input: CreateReservationRequest) {
  const key = IdempotencyKeySchema.safeParse(req.headers.get("Idempotency-Key"));
  if (!key.success) throw new DomainError("validation_failed", { fieldErrors: { "Idempotency-Key": ["Wymagany nagłówek UUID."] } });
  rateLimit(`reservation-create:${clientIp(req)}`, 10, 60 * 60_000);
  const result = await withRequestCtx(req, (ctx) => hold(ctx, input, { idempotencyKey: key.data }));
  // withRequestCtx has committed before the provider may perform network I/O.
  const session = await createPaymentSession(db, result.reservationId, { returnUrl: result.manageUrl });
  return { ...result, paymentUrl: session?.paymentUrl ?? null };
}
