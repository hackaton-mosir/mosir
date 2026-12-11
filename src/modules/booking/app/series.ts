import type { Ctx } from "@/src/core/ctx";
import { addLocalDays, instantToLocal } from "@/src/core/time";
import { DomainError } from "@/src/core/errors";
import { SeriesPreviewRequestSchema, type SeriesPreviewRequest, type SeriesPreviewResponse } from "@/src/contracts/api/facilities";
import { checkPeriods, type Period } from "@/src/modules/calendar";
import { getFacilityBySlug, type FacilityModel } from "@/src/modules/plans";
import { quoteFor } from "@/src/modules/pricing";
import { getSettingValues, type WeeklySchedule } from "@/src/modules/settings";
import { expandSeries, validateHold } from "../domain";
import { firstResource } from "../db";
export function validatePeriods(ctx: Ctx, model: FacilityModel, values: Record<string, unknown>, input: {
  type: "single" | "recurring"; slots: number; email: string; termsAccepted: boolean;
}, periods: Period[]) {
  const validation = validateHold({ ...input, periods, allowedTypes: model.booking.types, slotMinutes: model.booking.slotMinutes,
    maxSlots: model.booking.maxSlots, now: ctx.now, zone: model.timezone, leadMinutes: model.booking.leadMinutes,
    horizonDays: input.type === "recurring" ? model.booking.recurring.horizonDays : model.booking.horizonDays,
    minOccurrences: model.booking.recurring.minOccurrences,
    operatorHours: (values[model.calendar.operatorHoursSettingKey] ?? []) as WeeklySchedule,
    price: (start, end) => { const q = quoteFor(model, values, { start, end }); return "amount" in q ? q.amount : null; } });
  if (!validation.ok) throw new DomainError(validation.error);
}
export async function previewFor(ctx: Ctx, model: FacilityModel, resourceId: string, values: Record<string, unknown>, input: SeriesPreviewRequest): Promise<SeriesPreviewResponse> {
  const today = instantToLocal(ctx.now, model.timezone).date;
  if (input.dateFrom > input.dateTo) throw new DomainError("validation_failed");
  if (input.dateFrom < today) throw new DomainError("too_soon");
  if (input.dateTo > addLocalDays(today, model.booking.recurring.horizonDays)) throw new DomainError("too_far");
  const periods = expandSeries({ ...input, slotMinutes: model.booking.slotMinutes, zone: model.timezone });
  // Validate each period separately so blocked dates remain visible in the preview.
  const states = await checkPeriods(ctx, resourceId, periods);
  const occurrences = periods.map((period, i) => {
    const quote = quoteFor(model, values, period);
    let state: SeriesPreviewResponse["occurrences"][number]["state"] = states[i].state;
    if (state === "free") {
      try { validatePeriods(ctx, { ...model, booking: { ...model.booking, recurring: { ...model.booking.recurring, minOccurrences: 1 } } }, values,
        { type: "recurring", slots: input.slots, email: "preview@example.test", termsAccepted: true }, [period]); }
      catch (error) {
        if (!(error instanceof DomainError)) throw error;
        if (error.code === "too_soon") state = "too_soon";
        else if (["outside_operator_hours", "too_far", "no_price"].includes(error.code)) state = "closed";
        else throw error;
      }
    }
    return { start: period.start.toISOString(), end: period.end.toISOString(), state,
      ...("amount" in quote ? { amount: quote.amount } : {}), ...(states[i].note ? { note: states[i].note } : {}) };
  });
  const free = occurrences.filter((item) => item.state === "free");
  return { serverNow: ctx.now.toISOString(), occurrences, freeCount: free.length, totalAmount: free.reduce((sum, item) => sum + (item.amount ?? 0), 0) };
}
export async function seriesPreview(ctx: Ctx, slug: string, request: SeriesPreviewRequest): Promise<SeriesPreviewResponse> {
  const parsed = SeriesPreviewRequestSchema.safeParse(request);
  if (!parsed.success) throw new DomainError("validation_failed", parsed.error.issues);
  const record = await getFacilityBySlug(ctx.tx, slug);
  if (!record || record.disabledAt) throw new DomainError("not_found");
  if (!record.model.booking.types.includes("recurring")) throw new DomainError("type_not_allowed");
  const resource = await firstResource(ctx.tx, record.id, record.model.resources[0]?.name);
  return previewFor(ctx, record.model, resource.id, await getSettingValues(ctx.tx, record.id), request);
}
