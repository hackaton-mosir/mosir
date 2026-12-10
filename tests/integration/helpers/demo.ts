import { readFileSync } from "node:fs";
import { withCtx } from "@/src/core/ctx";
import type { Db } from "@/src/core/db";
import { addLocalDays, instantToLocal, localToInstant } from "@/src/core/time";
import { school, staffUser } from "@/src/db/schema";
import { recomputeBlocks } from "@/src/modules/calendar";
import { loadDemoPlans, publishPlan } from "@/src/modules/plans";
import { SCHOOLS, FACILITIES } from "@/lib/mock/facilities";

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
      { id: users.operator, name: "Operator MOSiR", email: "operator@mosir.demo", role: "operator" },
      { id: users.sp31, name: "Dyrektor SP 31", email: "sp31@mosir.demo", role: "school_admin", schoolId: schools["sp-31"] },
      { id: users.lo9, name: "Dyrektor IX LO", email: "lo9@mosir.demo", role: "school_admin", schoolId: schools["lo-9"] },
    ]);
    const models = loadDemoPlans();
    for (const [i, item] of FACILITIES.entries()) {
      const model = models[item.id];
      const published = await publishPlan(ctx, { schoolId: schools[item.schoolId], facilityId: demoId(100 + i), model,
        yaml: readFileSync(new URL(`../../../plans/demo/${item.id}.yaml`, import.meta.url), "utf8"), createdBy: users.operator });
      facilities[item.id] = published.facilityId;
      await recomputeBlocks(ctx, published.facilityId);
    }
    const nextDate = addLocalDays(instantToLocal(ctx.now).date, 1);
    await ctx.schedule({ type: "calendar.extend_horizon", payload: {}, runAt: localToInstant(nextDate, "03:00"), dedupeKey: `horizon:${nextDate}` });
  });
  return { schools, facilities, users, now: demoNow };
}
