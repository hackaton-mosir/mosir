import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { withCtx } from "@/src/core/ctx";
import type { Db } from "@/src/core/db";
import { addLocalDays, instantToLocal, localToInstant } from "@/src/core/time";
import { school, staffUser } from "@/src/db/schema";
import { recomputeBlocks } from "@/src/modules/calendar";
import { loadDemoPlans, publishPlan } from "@/src/modules/plans";
// Stable public identifiers, independent of the portal's mock fixtures.
const SCHOOLS = [
  { id: "sp-31", name: "Szkoła Podstawowa nr 31" },
  { id: "lo-9", name: "IX Liceum Ogólnokształcące" },
];
const facilitySlugs = ["orlik-husarska", "orlik-krasnicka", "sala-husarska", "sala-rury", "basen-rury"];

export const demoNow = new Date("2026-12-15T16:00:00Z");
export const demoId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
/** Structure only; future demo reservations belong to application use cases. */
export async function seedDemoStructure(db: Db) {
  const schools: Record<string, string> = {};
  const facilities: Record<string, string> = {};
  const users = { operator: demoId(10), sp31: demoId(11), lo9: demoId(12) };
  await withCtx({ db, now: demoNow }, async (ctx) => {
    for (const [i, item] of SCHOOLS.entries()) {
      schools[item.id] = demoId(i + 1);
      await ctx.tx.insert(school).values({ id: schools[item.id], slug: item.id, name: item.name, address: item.id === "sp-31" ? "ul. Husarska 7, Lublin" : "ul. Wiejska 1, Lublin" });
    }
    await ctx.tx.insert(staffUser).values([
      { id: users.operator, name: "Operator MOSiR", email: "operator@example.com", role: "operator" },
      { id: users.sp31, name: "Dyrektor SP 31", email: "dyrektor.sp31@example.com", role: "school_admin", schoolId: schools["sp-31"] },
      { id: users.lo9, name: "Dyrektor IX LO", email: "dyrektor.lo9@example.com", role: "school_admin", schoolId: schools["lo-9"] },
    ]);
    const plansDirectory = process.env.PLANS_DIR ?? resolve(process.cwd(), "plans");
    const models = loadDemoPlans(plansDirectory);
    for (const [i, slug] of facilitySlugs.entries()) {
      const model = models[slug];
      const published = await publishPlan(ctx, { schoolId: schools[model.school], facilityId: demoId(100 + i), model,
        yaml: readFileSync(resolve(plansDirectory, "demo", `${slug}.yaml`), "utf8"), createdBy: users.operator });
      facilities[slug] = published.facilityId;
      await recomputeBlocks(ctx, published.facilityId);
    }
    const nextDate = addLocalDays(instantToLocal(ctx.now).date, 1);
    await ctx.schedule({ type: "calendar.extend_horizon", payload: {}, runAt: localToInstant(nextDate, "03:00"), dedupeKey: `horizon:${nextDate}` });
  });
  return { schools, facilities, users, now: demoNow };
}
