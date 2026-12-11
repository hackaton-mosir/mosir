import { eq } from "drizzle-orm";
import type { z } from "zod";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { facility, planVersion, resource, school } from "@/src/db/schema";
import { FacilityInput, SchoolInput } from "@/src/contracts/staff";
import { cardOf, getFacilityById, loadPlan, publishPlan } from "@/src/modules/plans";
import { recomputeBlocks } from "@/src/modules/calendar";
import { ensureSimDevices } from "@/src/modules/access";

export async function onboardingView(ctx: Ctx) {
  return { schools: await ctx.tx.select().from(school).orderBy(school.name),
    facilities: await ctx.tx.select({ id: facility.id, name: facility.name, schoolId: facility.schoolId, disabledAt: facility.disabledAt })
      .from(facility).orderBy(facility.name) };
}
export async function addSchool(ctx: Ctx, raw: z.infer<typeof SchoolInput>) {
  const input = SchoolInput.parse(raw);
  await lockKeys(ctx, ["onboarding"]);
  if ((await ctx.tx.select({ id: school.id }).from(school).where(eq(school.slug, input.slug))).length) throw new DomainError("validation_failed", { formErrors: ["Ten identyfikator szkoły jest już zajęty."] });
  const id = newId();
  await ctx.tx.insert(school).values({ id, ...input, createdAt: ctx.now });
  await ctx.emit("school.created", { schoolId: id }, { subjectId: id });
  return { id };
}
/** Reuse the published plan as a template. A new facility starts disabled pending school review. */
export async function addFacility(ctx: Ctx, raw: z.infer<typeof FacilityInput>) {
  const input = FacilityInput.parse(raw);
  await lockKeys(ctx, ["onboarding"]);
  const [owner] = await ctx.tx.select().from(school).where(eq(school.id, input.schoolId));
  const template = await getFacilityById(ctx.tx, input.templateId);
  if (!owner || !template) throw new DomainError("not_found");
  if ((await ctx.tx.select({ id: facility.id }).from(facility).where(eq(facility.slug, input.slug))).length) throw new DomainError("validation_failed", { formErrors: ["Ten identyfikator obiektu jest już zajęty."] });
  const [source] = await ctx.tx.select().from(planVersion).where(eq(planVersion.id, template.planVersionId));
  const checked = loadPlan(source.yaml, { card: { ...cardOf(template.model), slug: input.slug, urlSlug: input.slug,
    name: input.name, address: input.address, school: owner.name } });
  if (!checked.ok) throw new DomainError("plan_invalid", { errors: checked.errors });
  const id = newId();
  await publishPlan(ctx, { schoolId: owner.id, facilityId: id, model: checked.model, yaml: source.yaml, createdBy: ctx.actor.id });
  await ctx.tx.update(facility).set({ disabledAt: ctx.now }).where(eq(facility.id, id));
  await recomputeBlocks(ctx, id);
  await ensureSimDevices(ctx.tx, id);
  await ctx.emit("facility.onboarded", { facilityId: id }, { facilityId: id, subjectId: id });
  return { id };
}
export async function setFacilityDisabled(ctx: Ctx, id: string, disabled: boolean) {
  await lockKeys(ctx, [`plan:${id}`]);
  const resources = await ctx.tx.select({ id: resource.id }).from(resource).where(eq(resource.facilityId, id));
  // Same resource locks and re-read as hold(): a committed disable excludes subsequent bookings.
  await lockKeys(ctx, resources.map((row) => `resource:${row.id}`));
  const [updated] = await ctx.tx.update(facility).set({ disabledAt: disabled ? ctx.now : null }).where(eq(facility.id, id)).returning({ id: facility.id });
  if (!updated) throw new DomainError("not_found");
  await ctx.emit(disabled ? "facility.disabled" : "facility.enabled", { facilityId: id }, { facilityId: id, subjectId: id });
}
