import { and, eq, gt, inArray, lt } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import type { EventHandler } from "@/src/core/events";
import type { JobHandler } from "@/src/core/jobs";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { addLocalDays, instantToLocal, localToInstant } from "@/src/core/time";
import { calendarEntry, facility } from "@/src/db/schema";
import { buildBlocks, diffBlocks, type DateBlock } from "../domain";
import { calendarModel, facilityResources } from "../db";
export async function recomputeBlocks(ctx: Ctx, facilityId: string): Promise<void> {
  const resources = await facilityResources(ctx.tx, facilityId);
  await lockKeys(ctx, resources.map((row) => `resource:${row.id}`));
  const { model, values } = await calendarModel(ctx.tx, facilityId);
  const from = instantToLocal(ctx.now, model.timezone).date;
  const to = addLocalDays(from, 199);
  const start = localToInstant(from, "00:00", model.timezone);
  const end = localToInstant(addLocalDays(to, 1), "00:00", model.timezone);
  const desired = buildBlocks({ dateFrom: from, dateTo: to, zone: model.timezone, schoolSchedule: model.calendar.schoolWeekly,
    schoolFreeDays: (values[model.calendar.schoolDaysOffSettingKey ?? ""] ?? []) as string[],
    schoolBlocks: model.calendar.schoolSettingKeys.flatMap((key) => (values[key] ?? []) as DateBlock[]),
    maintenanceBlocks: (values[model.calendar.maintenanceSettingKey ?? ""] ?? []) as DateBlock[] });
  for (const resource of resources) {
    const existing = (await ctx.tx.select().from(calendarEntry).where(and(eq(calendarEntry.resourceId, resource.id), eq(calendarEntry.layer, 0),
      eq(calendarEntry.active, true), gt(calendarEntry.endsAt, start), lt(calendarEntry.startsAt, end))))
      .map((row) => ({ ...row, start: row.startsAt, end: row.endsAt }));
    const { toInsert, toDelete } = diffBlocks(desired, existing);
    for (const block of toInsert) {
      const collisions = await ctx.tx.select().from(calendarEntry).where(and(eq(calendarEntry.resourceId, resource.id), eq(calendarEntry.layer, 1),
        eq(calendarEntry.active, true), lt(calendarEntry.startsAt, block.end), gt(calendarEntry.endsAt, block.start)));
      if (collisions.length) await ctx.emit("calendar.conflict_detected", { occurrenceIds: [...new Set(collisions.map((row) => row.sourceKey))],
        blockKey: block.sourceKey, note: block.publicNote ?? "Obiekt zarezerwowany przez szkołę lub operatora" }, { facilityId });
    }
    const deletions = toDelete.filter((row) => row.start >= start).map((row) => row.id);
    if (deletions.length) await ctx.tx.delete(calendarEntry).where(inArray(calendarEntry.id, deletions));
    if (toInsert.length) await ctx.tx.insert(calendarEntry).values(toInsert.map((block) => ({ id: newId(), resourceId: resource.id,
      facilityId, startsAt: block.start, endsAt: block.end, layer: 0, kind: block.kind, sourceKey: block.sourceKey, publicNote: block.publicNote })));
    // Notes are editable without changing the block identity.
    for (const row of existing) {
      const block = desired.find((block) => block.sourceKey === row.sourceKey && +block.start === +row.start && +block.end === +row.end);
      if (block && (block.publicNote !== row.publicNote || block.kind !== row.kind)) await ctx.tx.update(calendarEntry)
        .set({ publicNote: block.publicNote, kind: block.kind }).where(and(eq(calendarEntry.id, row.id), eq(calendarEntry.active, true)));
    }
  }
}
export const onSettingsChanged: EventHandler<"settings.changed"> = async (ctx, payload, event) => {
  if (!event.facilityId) return;
  const { model } = await calendarModel(ctx.tx, event.facilityId);
  if ([...model.calendar.schoolSettingKeys, model.calendar.maintenanceSettingKey, model.calendar.schoolDaysOffSettingKey].includes(payload.key)) {
    await recomputeBlocks(ctx, event.facilityId);
  }
};
export const extendHorizon: JobHandler = async (ctx, payload) => {
  const ids = typeof payload.facilityId === "string" ? [payload.facilityId] : (await ctx.tx.select({ id: facility.id }).from(facility)).map((row) => row.id);
  for (const id of ids) await recomputeBlocks(ctx, id);
  const nextDate = addLocalDays(instantToLocal(ctx.now).date, 1);
  await ctx.schedule({ type: "calendar.extend_horizon", payload, runAt: localToInstant(nextDate, "03:00"), dedupeKey: `horizon:${nextDate}${typeof payload.facilityId === "string" ? `:${payload.facilityId}` : ""}` });
};
