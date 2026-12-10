import { and, desc, eq } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import { DomainError } from "@/src/core/errors";
import { facility, planVersion, settingValue } from "@/src/db/schema";
import type { SettingDeclaration } from "./types";
export type SettingsModel = { timezone: string; settings: Record<string, SettingDeclaration> };
export async function settingsModel(db: DbExecutor, facilityId: string) {
  const [row] = await db.select({ schoolId: facility.schoolId, compiled: planVersion.compiled }).from(facility)
    .innerJoin(planVersion, eq(planVersion.id, facility.currentPlanVersionId)).where(eq(facility.id, facilityId));
  if (!row) throw new DomainError("not_found");
  return { schoolId: row.schoolId, model: row.compiled as unknown as SettingsModel };
}
export async function latestSettings(db: DbExecutor, facilityId: string) {
  return db.selectDistinctOn([settingValue.key]).from(settingValue).where(eq(settingValue.facilityId, facilityId))
    .orderBy(settingValue.key, desc(settingValue.version));
}
export async function latestSetting(db: DbExecutor, facilityId: string, key: string) {
  const [row] = await db.select().from(settingValue).where(and(eq(settingValue.facilityId, facilityId), eq(settingValue.key, key)))
    .orderBy(desc(settingValue.version)).limit(1);
  return row;
}
export async function getSettingValues(db: DbExecutor, facilityId: string): Promise<Record<string, unknown>> {
  return Object.fromEntries((await latestSettings(db, facilityId)).map((row) => [row.key, row.value]));
}
