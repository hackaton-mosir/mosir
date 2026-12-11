import { desc, eq } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { lockKeys } from "@/src/core/locks";
import { planVersion } from "@/src/db/schema";
import { recomputeBlocks } from "@/src/modules/calendar";
import { checkPlanDraft, planDictionary, planVersions, publishPlan, summarizePlan } from "@/src/modules/plans";
import { secretNames } from "@/src/modules/secrets";
import { staffActor, staffFacility } from "./panel";
import type { Session } from "./session";

/** Current plan, history and the DSL vocabulary for the panel editor. Read-only for the MOSiR operator. */
export async function panelPlan(ctx: Ctx, id: string, session: Session | null) {
  const actor = staffActor(session);
  const record = await staffFacility(ctx, id, session);
  const versions = await planVersions(ctx.tx, record.id);
  // A facility exists only with a published plan (facility_current_plan_fk), so there is always one in force.
  const current = versions.find((version) => version.status === "published")!;
  return {
    facilityId: record.id, canPublish: actor.role === "school_admin", current, versions,
    template: null, summary: summarizePlan(record.model), dictionary: planDictionary(),
  };
}

/** "Sprawdź": pure validation, nothing is written. */
export async function checkPanelPlan(ctx: Ctx, id: string, yaml: string, session: Session | null) {
  const record = await staffFacility(ctx, id, session, "plan.validate");
  const check = checkPlanDraft(yaml, { current: record.model, secrets: await secretNames(ctx.tx, record.id) });
  return { ok: check.ok, errors: check.errors, warnings: check.warnings, changedSections: check.changedSections,
    summary: check.ok ? summarizePlan(check.model) : null };
}

/**
 * "Opublikuj": new immutable plan version, calendar blocks recomputed in the same transaction.
 * Device and path changes are refused while future grants exist (`paths_in_use`, in publishPlan).
 */
export async function publishPanelPlan(ctx: Ctx, id: string, input: { yaml: string; expectedVersion: number }, session: Session | null) {
  const actor = staffActor(session);
  const record = await staffFacility(ctx, id, session, "plan.publish");
  await lockKeys(ctx, [`plan:${record.id}`]);
  const [latest] = await ctx.tx.select({ number: planVersion.number }).from(planVersion)
    .where(eq(planVersion.facilityId, record.id)).orderBy(desc(planVersion.number)).limit(1);
  if (latest!.number !== input.expectedVersion) throw new DomainError("plan_version_conflict");
  // A missing secret is a warning, not an error: the director may publish first and paste the key afterwards.
  const check = checkPlanDraft(input.yaml, { current: record.model, secrets: await secretNames(ctx.tx, record.id) });
  if (!check.ok) throw new DomainError("plan_invalid", { errors: check.errors });
  const published = await publishPlan(ctx, { schoolId: record.schoolId, facilityId: record.id, model: check.model, yaml: input.yaml, createdBy: actor.id });
  await recomputeBlocks(ctx, record.id);
  const number = input.expectedVersion + 1;
  await ctx.emit("plan.published", { planVersionId: published.planVersionId, number, changedSections: check.changedSections }, { facilityId: record.id });
  return { number, changedSections: check.changedSections };
}
