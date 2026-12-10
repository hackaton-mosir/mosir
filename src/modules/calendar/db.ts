import { and, desc, eq, gt, lt } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import { DomainError } from "@/src/core/errors";
import { calendarEntry, facility, planVersion, resource, settingValue } from "@/src/db/schema";
import type { CalendarEntry, WeeklySchedule } from "./domain";
export type CalendarModel = {
  timezone: string; resources: { name: string }[]; pricing: { settingKey: string };
  booking: { slotMinutes: number; leadMinutes: number; horizonDays: number };
  calendar: { schoolWeekly: WeeklySchedule; schoolSettingKeys: string[]; maintenanceSettingKey?: string;
    schoolDaysOffSettingKey?: string; operatorHoursSettingKey: string };
};
export async function calendarModel(db: DbExecutor, facilityId: string) {
  const [row] = await db.select({ compiled: planVersion.compiled }).from(facility)
    .innerJoin(planVersion, eq(planVersion.id, facility.currentPlanVersionId)).where(eq(facility.id, facilityId));
  if (!row) throw new DomainError("not_found");
  const rows = await db.selectDistinctOn([settingValue.key]).from(settingValue).where(eq(settingValue.facilityId, facilityId))
    .orderBy(settingValue.key, desc(settingValue.version));
  return { model: row.compiled as unknown as CalendarModel, values: Object.fromEntries(rows.map((row) => [row.key, row.value])) };
}
export async function facilityResources(db: DbExecutor, facilityId: string) {
  return db.select().from(resource).where(eq(resource.facilityId, facilityId)).orderBy(resource.name);
}
export async function rangeEntries(db: DbExecutor, resourceId: string, start: Date, end: Date): Promise<CalendarEntry[]> {
  const rows = await db.select().from(calendarEntry).where(and(eq(calendarEntry.resourceId, resourceId), eq(calendarEntry.active, true),
    lt(calendarEntry.startsAt, end), gt(calendarEntry.endsAt, start)));
  return rows.map((row) => ({ start: row.startsAt, end: row.endsAt, layer: row.layer as 0 | 1,
    kind: row.kind, publicNote: row.publicNote, expiresAt: row.expiresAt }));
}
