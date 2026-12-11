import { eq } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import { facility, planVersion } from "@/src/db/schema";
import type { FacilityModel } from "./types";

/**
 * Odczyt modelu obiektu z opublikowanej wersji planu. Wersje planu są niezmienne,
 * więc cache po id wersji nigdy nie wymaga unieważniania.
 */
const cache = new Map<string, FacilityModel>();

export type FacilityRecord = {
  id: string;
  slug: string;
  schoolId: string;
  timezone: string;
  planVersionId: string;
  disabledAt: Date | null;
  /** WGS84 position from the CMS; null for facilities placed by the portal's pilot table. */
  coords: { lat: number; lng: number } | null;
  model: FacilityModel;
};

async function loadVersion(db: DbExecutor, planVersionId: string): Promise<FacilityModel> {
  const hit = cache.get(planVersionId);
  if (hit) return hit;
  const [row] = await db.select({ compiled: planVersion.compiled }).from(planVersion).where(eq(planVersion.id, planVersionId));
  // facility_current_plan_fk: a facility can only point at a plan version that exists.
  const model = row!.compiled as unknown as FacilityModel;
  cache.set(planVersionId, model);
  return model;
}

async function toRecord(db: DbExecutor, row: typeof facility.$inferSelect | undefined): Promise<FacilityRecord | null> {
  if (!row || !row.currentPlanVersionId) return null;
  return {
    id: row.id,
    disabledAt: row.disabledAt,
    coords: row.lat !== null && row.lng !== null ? { lat: row.lat, lng: row.lng } : null,
    slug: row.slug,
    schoolId: row.schoolId,
    timezone: row.timezone,
    planVersionId: row.currentPlanVersionId,
    model: await loadVersion(db, row.currentPlanVersionId),
  };
}

export async function getFacilityById(db: DbExecutor, facilityId: string): Promise<FacilityRecord | null> {
  const [row] = await db.select().from(facility).where(eq(facility.id, facilityId));
  return toRecord(db, row);
}

export async function getFacilityBySlug(db: DbExecutor, slug: string): Promise<FacilityRecord | null> {
  const [row] = await db.select().from(facility).where(eq(facility.slug, slug));
  return toRecord(db, row);
}

export async function listFacilities(db: DbExecutor): Promise<FacilityRecord[]> {
  const rows = await db.select().from(facility).orderBy(facility.slug);
  const records = await Promise.all(rows.map((row) => toRecord(db, row)));
  return records.filter((r): r is FacilityRecord => r !== null);
}
