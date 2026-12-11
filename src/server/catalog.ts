import { desc, inArray } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import { school, settingValue } from "@/src/db/schema";
import { listFacilities, type FacilityRecord } from "@/src/modules/plans";

/**
 * Rarely changing, display-only facility data: published plan, school name and latest setting values.
 * Slots, prices per slot and every booking decision stay on live reads; this data may be served from a cache.
 */
export type CatalogEntry = { record: FacilityRecord; schoolName: string | null; settings: Record<string, unknown> };
export type Catalog = CatalogEntry[];

/** Three queries regardless of the number of facilities. */
export async function loadCatalog(db: DbExecutor): Promise<Catalog> {
  const records = (await listFacilities(db)).filter(record => !record.disabledAt);
  if (!records.length) return [];
  const facilityIds = records.map((record) => record.id);
  const schoolIds = [...new Set(records.map((record) => record.schoolId))];
  const schools = await db.select({ id: school.id, name: school.name }).from(school).where(inArray(school.id, schoolIds));
  const settings = await db.selectDistinctOn([settingValue.facilityId, settingValue.key],
    { facilityId: settingValue.facilityId, key: settingValue.key, value: settingValue.value })
    .from(settingValue).where(inArray(settingValue.facilityId, facilityIds))
    .orderBy(settingValue.facilityId, settingValue.key, desc(settingValue.version));
  const schoolNames = new Map(schools.map((row) => [row.id, row.name]));
  return records.map((record) => ({
    record,
    schoolName: schoolNames.get(record.schoolId) ?? null,
    settings: Object.fromEntries(settings.filter((row) => row.facilityId === record.id).map((row) => [row.key, row.value])),
  }));
}
