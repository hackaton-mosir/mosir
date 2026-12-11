import { and, count, eq, gt } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { DomainError, pgCode } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { addMinutes } from "@/src/core/time";
import { occurrence, reservation } from "@/src/db/schema";
import { CreateReservationRequestSchema, IdempotencyKeySchema, type CreateReservationRequest, type CreateReservationResponse } from "@/src/contracts/api/reservations";
import { checkPeriods, occupy, type Period } from "@/src/modules/calendar";
import { getFacilityBySlug } from "@/src/modules/plans";
import { quoteFor } from "@/src/modules/pricing";
import { getSettingValues } from "@/src/modules/settings";
import { shortCode } from "../domain";
import { firstResource, hash, manageToken, occurrencesFor, tokenHash, type ReservationRow } from "../db";
import { confirmationStep } from "./ports";
import { expireDue } from "./lifecycle";
import { previewFor, validatePeriods } from "./series";
async function response(ctx: Ctx, row: ReservationRow): Promise<CreateReservationResponse> {
  const occurrences = await occurrencesFor(ctx.tx, row.id);
  return { serverNow: ctx.now.toISOString(), reservationId: row.id, shortCode: shortCode(row.id), status: "held",
    holdExpiresAt: row.holdExpiresAt?.toISOString() ?? String(row.recurrence?._holdExpiresAt), amount: row.priceAmount,
    occurrences: occurrences.map((o) => ({ id: o.id, start: o.startsAt.toISOString(), end: o.endsAt.toISOString(), amount: o.priceAmount })),
    manageUrl: `/r/${manageToken(row)}`, paymentUrl: null };
}
export async function hold(ctx: Ctx, raw: CreateReservationRequest, options: { idempotencyKey: string }): Promise<CreateReservationResponse> {
  const parsed = CreateReservationRequestSchema.safeParse(raw);
  if (!parsed.success || !IdempotencyKeySchema.safeParse(options.idempotencyKey).success) throw new DomainError("validation_failed", parsed.success ? undefined : parsed.error.issues);
  const input = parsed.data;
  const { idempotencyKey } = options;
  // Serialize retries even if they arrive with a different email/resource.
  await lockKeys(ctx, [`idempotency:${idempotencyKey}`]);
  const [existing] = await ctx.tx.select().from(reservation).where(eq(reservation.idempotencyKey, idempotencyKey));
  if (existing) return response(ctx, existing);
  let record = await getFacilityBySlug(ctx.tx, input.facilitySlug);
  if (!record || record.disabledAt) throw new DomainError("not_found");
  const resource = await firstResource(ctx.tx, record.id, record.model.resources[0]?.name);
  const email = input.email.trim().toLowerCase();
  const emailHash = hash(email);
  await lockKeys(ctx, [`email:${emailHash}`, `resource:${resource.id}`]);
  record = await getFacilityBySlug(ctx.tx, input.facilitySlug);
  if (!record || record.disabledAt) throw new DomainError("not_found");
  const values = await getSettingValues(ctx.tx, record.id);
  await expireDue(ctx, resource.id);
  const [active] = await ctx.tx.select({ total: count() }).from(reservation)
    .where(and(eq(reservation.emailHash, emailHash), eq(reservation.status, "held"), gt(reservation.holdExpiresAt, ctx.now)));
  if (active.total >= record.model.booking.maxActiveHoldsPerEmail) throw new DomainError("too_many_holds");
  let periods: Period[];
  if (input.type === "single") {
    const start = new Date(input.start);
    periods = [{ start, end: addMinutes(start, input.slots * record.model.booking.slotMinutes) }];
  } else {
    const preview = await previewFor(ctx, record.model, resource.id, values, input);
    const starts = preview.occurrences.filter((o) => o.state === "free").map((o) => o.start).sort();
    const expected = [...new Set(input.expectedStarts.map((start) => new Date(start).toISOString()))].sort();
    if (starts.length !== input.expectedStarts.length || JSON.stringify(starts) !== JSON.stringify(expected)) throw new DomainError("series_changed", preview);
    periods = preview.occurrences.filter((o) => o.state === "free").map((o) => ({ start: new Date(o.start), end: new Date(o.end) }));
  }
  const states = await checkPeriods(ctx, resource.id, periods);
  // School/maintenance take precedence even when that period is outside commercial hours.
  if (states.some((s) => s.state === "school")) throw new DomainError("school_time");
  if (states.some((s) => s.state === "maintenance")) throw new DomainError("maintenance");
  validatePeriods(ctx, record.model, values, input, periods);
  if (states.some((s) => s.state === "taken")) throw new DomainError("slot_taken");
  const quotes = periods.map((period) => quoteFor(record.model, values, period));
  const amounts = quotes.map((q) => { if (!("amount" in q)) throw new DomainError("no_price"); return q.amount; });
  const id = newId();
  const holdMinutes = record.model.booking.holdSettingKey ? Number(values[record.model.booking.holdSettingKey]) : record.model.booking.holdMinutes;
  const holdExpiresAt = addMinutes(ctx.now, holdMinutes);
  const token = manageToken({ id, idempotencyKey });
  try {
    const [row] = await ctx.tx.insert(reservation).values({ id, facilityId: record.id, resourceId: resource.id, planVersionId: record.planVersionId,
      type: input.type, recurrence: { ...(input.type === "recurring" ? { weekdays: input.weekdays, timeFrom: input.timeFrom, slots: input.slots, dateFrom: input.dateFrom, dateTo: input.dateTo } : {}), _holdExpiresAt: holdExpiresAt.toISOString() },
      status: "held", email, emailHash, priceAmount: amounts.reduce((sum, n) => sum + n, 0), pricingVersion: "version" in quotes[0] ? quotes[0].version : "",
      holdExpiresAt, manageTokenHash: tokenHash(token), manageTokenExpiresAt: addMinutes(periods[periods.length - 1].end, 30 * 24 * 60), idempotencyKey, createdAt: ctx.now }).returning();
    const occurrences = periods.map((period, i) => ({ id: newId(), reservationId: id, startsAt: period.start, endsAt: period.end,
      slotsCount: input.slots, priceAmount: amounts[i], status: "active" as const, createdAt: ctx.now }));
    await ctx.tx.insert(occurrence).values(occurrences);
    await occupy(ctx, resource.id, occurrences.map((o) => ({ occurrenceId: o.id, start: o.startsAt, end: o.endsAt, expiresAt: holdExpiresAt })));
    await confirmationStep.start(ctx, { reservationId: id, amount: row.priceAmount, holdExpiresAt });
    await ctx.schedule({ type: "booking.hold_expired", payload: { reservationId: id }, runAt: holdExpiresAt, dedupeKey: `hold:${id}` });
    await ctx.emit("reservation.held", { reservationId: id, type: input.type, holdExpiresAt: holdExpiresAt.toISOString(), amount: row.priceAmount,
      occurrences: occurrences.map((o) => ({ id: o.id, start: o.startsAt.toISOString(), end: o.endsAt.toISOString() })) }, { facilityId: record.id, subjectId: id });
    return response(ctx, row);
  } catch (error) { if (pgCode(error)?.code === "23P01") throw new DomainError("slot_taken"); throw error; }
}
