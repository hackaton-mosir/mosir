import { and, desc, eq } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import { damageReport } from "@/src/db/schema";

// Deliberately omit binary data from history queries.
const metadata = { id: damageReport.id, occurrenceId: damageReport.occurrenceId, previousOccurrenceId: damageReport.previousOccurrenceId,
  at: damageReport.reportedAt, description: damageReport.description };
export function reportsForFacility(db: DbExecutor, facilityId: string) {
  return db.select(metadata).from(damageReport).where(eq(damageReport.facilityId, facilityId)).orderBy(desc(damageReport.reportedAt), desc(damageReport.id));
}
export function reportsForOccurrence(db: DbExecutor, occurrenceId: string) {
  return db.select(metadata).from(damageReport).where(eq(damageReport.occurrenceId, occurrenceId)).orderBy(desc(damageReport.reportedAt));
}
export async function reportPhoto(db: DbExecutor, id: string, occurrenceId?: string) {
  const [row] = await db.select({ facilityId: damageReport.facilityId, bytes: damageReport.photo, type: damageReport.photoType })
    .from(damageReport).where(and(eq(damageReport.id, id), occurrenceId ? eq(damageReport.occurrenceId, occurrenceId) : undefined));
  return row ?? null;
}
