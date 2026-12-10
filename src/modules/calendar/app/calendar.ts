import { and, eq, inArray } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { LocalDateSchema } from "@/src/contracts/api/common";
import { DomainError } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { addLocalDays, eachLocalDay, localToInstant } from "@/src/core/time";
import { calendarEntry, resource } from "@/src/db/schema";
import { buildSlotGrid, checkPeriods as check, type Period, type WeeklySchedule } from "../domain";
import { calendarModel, facilityResources, rangeEntries, type CalendarModel } from "../db";
export type CalendarPricing = (model: CalendarModel, values: Record<string, unknown>, period: Period) => number | null;
let price: CalendarPricing = () => null;
export function setCalendarPricing(provider: CalendarPricing): void { price = provider; }
export async function freeSlots(ctx: Ctx, facilityId: string, fromDate: string, days: number) {
  if (!LocalDateSchema.safeParse(fromDate).success || !Number.isInteger(days) || days < 1 || days > 200) throw new DomainError("validation_failed");
  const { model, values } = await calendarModel(ctx.tx, facilityId);
  const item = (await facilityResources(ctx.tx, facilityId)).find((item) => item.name === model.resources[0]?.name);
  if (!item) throw new DomainError("not_found");
  const entries = await rangeEntries(ctx.tx, item.id, localToInstant(fromDate, "00:00", model.timezone), localToInstant(addLocalDays(fromDate, days), "00:00", model.timezone));
  return buildSlotGrid({ days: eachLocalDay(fromDate, addLocalDays(fromDate, days - 1)), zone: model.timezone,
    operatorHours: (values[model.calendar.operatorHoursSettingKey] ?? []) as WeeklySchedule,
    slotMinutes: model.booking.slotMinutes, entries, now: ctx.now, leadMinutes: model.booking.leadMinutes,
    horizonDays: model.booking.horizonDays, price: (start, end) => price(model, values, { start, end }) });
}
export async function checkPeriods(ctx: Ctx, resourceId: string, periods: Period[]) {
  if (!periods.length) return [];
  const start = new Date(Math.min(...periods.map((p) => p.start.getTime())));
  const end = new Date(Math.max(...periods.map((p) => p.end.getTime())));
  return check({ periods, entries: await rangeEntries(ctx.tx, resourceId, start, end), now: ctx.now });
}
export async function occupy(ctx: Ctx, resourceId: string, periods: (Period & { occurrenceId: string; expiresAt?: Date })[]): Promise<void> {
  if (!periods.length) return;
  const [item] = await ctx.tx.select().from(resource).where(eq(resource.id, resourceId));
  if (!item) throw new DomainError("not_found");
  await ctx.tx.insert(calendarEntry).values(periods.map((period) => ({ id: newId(), resourceId, facilityId: item.facilityId,
    startsAt: period.start, endsAt: period.end, layer: 1, kind: "booking" as const, sourceKey: period.occurrenceId, expiresAt: period.expiresAt })));
}
export async function markConfirmed(ctx: Ctx, occurrenceIds: string[]): Promise<void> {
  if (!occurrenceIds.length) return;
  await ctx.tx.update(calendarEntry).set({ expiresAt: null }).where(and(eq(calendarEntry.layer, 1), eq(calendarEntry.active, true), inArray(calendarEntry.sourceKey, occurrenceIds)));
}
export async function release(ctx: Ctx, occurrenceIds: string[]): Promise<void> {
  if (!occurrenceIds.length) return;
  await ctx.tx.update(calendarEntry).set({ active: false }).where(and(eq(calendarEntry.layer, 1), eq(calendarEntry.active, true), inArray(calendarEntry.sourceKey, occurrenceIds)));
}
