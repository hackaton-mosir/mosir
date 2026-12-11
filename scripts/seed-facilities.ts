/**
 * Adds the fictional Lublin catalogue (src/db/seed/lublin-catalog.ts) to an existing database.
 * Idempotent: schools and facilities that already exist (by slug) are skipped.
 * Uses the same plan publication, calendar and simulator steps as panel onboarding.
 *
 *   npm run db:seed:catalog            # DATABASE_URL from .env.local or the environment
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { eq, inArray } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { withCtx } from "@/src/core/ctx";
import { closeDb, db } from "@/src/core/db";
import { newId } from "@/src/core/ids";
import { logger } from "@/src/core/logger";
import { facility, school, staffUser } from "@/src/db/schema";
import { recomputeBlocks } from "@/src/modules/calendar";
import { ensureSimDevices } from "@/src/modules/access";
import { loadPlan, plansDirectory, publishPlan, readDemoCms } from "@/src/modules/plans";
import { lublinCatalog } from "@/src/db/seed/lublin-catalog";

async function main() {
  bootstrap();
  const { schools, facilities } = lublinCatalog();
  const directory = plansDirectory();
  const cms = readDemoCms(directory);
  const templates = new Map<string, string>();
  const templateYaml = (slug: string) => {
    if (!templates.has(slug)) templates.set(slug, readFileSync(resolve(directory, "demo", `${slug}.yaml`), "utf8"));
    return templates.get(slug)!;
  };

  const [operator] = await db.select({ id: staffUser.id }).from(staffUser).where(eq(staffUser.role, "operator")).limit(1);
  const existingSchools = await db.select({ id: school.id, slug: school.slug }).from(school)
    .where(inArray(school.slug, schools.map((s) => s.slug)));
  const schoolIds = new Map(existingSchools.map((row) => [row.slug, row.id]));
  const newSchools = schools.filter((s) => !schoolIds.has(s.slug)).map((s) => ({ id: newId(), slug: s.slug, name: s.name, address: s.address }));
  if (newSchools.length) await db.insert(school).values(newSchools);
  for (const row of newSchools) schoolIds.set(row.slug, row.id);

  const taken = new Set((await db.select({ slug: facility.slug }).from(facility)
    .where(inArray(facility.slug, facilities.map((f) => f.card.slug)))).map((row) => row.slug));
  let added = 0;
  for (const item of facilities) {
    if (taken.has(item.card.slug)) continue;
    const yaml = templateYaml(item.template);
    const checked = loadPlan(yaml, { card: item.card, seed: { devices: cms[item.template]?.devices, settings: item.seed.settings } });
    if (!checked.ok) throw new Error(`Plan ${item.card.slug}: ${checked.errors.map((e) => e.message).join("; ")}`);
    await withCtx({}, async (ctx) => {
      const { facilityId } = await publishPlan(ctx, { schoolId: schoolIds.get(item.school.slug)!, facilityId: newId(),
        model: checked.model, yaml, createdBy: operator?.id });
      await ctx.tx.update(facility).set({ lat: item.coords.lat, lng: item.coords.lng }).where(eq(facility.id, facilityId));
      await recomputeBlocks(ctx, facilityId);
      await ensureSimDevices(ctx.tx, facilityId);
    });
    added += 1;
    logger.info("Facility seeded", { slug: item.card.slug, added });
  }
  logger.info("Catalogue seed done", { schoolsAdded: newSchools.length, facilitiesAdded: added, facilitiesSkipped: taken.size });
}

main().catch((error: unknown) => { logger.error("Catalogue seed failed", { error }); process.exitCode = 1; }).finally(closeDb);
