import { desc, eq } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { lockKeys } from "@/src/core/locks";
import { planVersion, settingValue } from "@/src/db/schema";
import { recomputeBlocks } from "@/src/modules/calendar";
import { checkPlanDraft, planDictionary, planVersions, publishPlan, readPlanTemplates, summarizePlan, templateOf } from "@/src/modules/plans";
import { staffActor, staffFacility } from "./panel";
import type { Session } from "./session";

async function settingKeys(ctx: Ctx, facilityId: string): Promise<string[]> {
  const rows = await ctx.tx.selectDistinct({ key: settingValue.key }).from(settingValue).where(eq(settingValue.facilityId, facilityId));
  return rows.map((row) => row.key);
}

/** Current plan, history, template and the DSL vocabulary for the panel editor. Read-only for schools. */
export async function panelPlan(ctx: Ctx, id: string, session: Session | null) {
  const actor = staffActor(session);
  const record = await staffFacility(ctx, id, session);
  const versions = await planVersions(ctx.tx, record.id);
  const current = versions.find((version) => version.status === "published") ?? versions[0];
  const name = templateOf(current.yaml);
  const templates = readPlanTemplates();
  return {
    facilityId: record.id, canPublish: actor.role === "operator", current, versions,
    template: name && Object.hasOwn(templates, name) ? { name, yaml: templates[name] } : null,
    summary: summarizePlan(record.model, name), dictionary: planDictionary(),
  };
}

/** "Sprawdź": pure validation, nothing is written. */
export async function checkPanelPlan(ctx: Ctx, id: string, yaml: string, session: Session | null) {
  const record = await staffFacility(ctx, id, session);
  const check = checkPlanDraft(yaml, { templates: readPlanTemplates(), current: record.model, settingKeys: await settingKeys(ctx, record.id) });
  return { ok: check.ok, errors: check.errors, changedSections: check.changedSections,
    summary: check.ok ? summarizePlan(check.model, templateOf(yaml)) : null };
}

/**
 * "Opublikuj": new immutable plan version, calendar blocks recomputed in the same transaction.
 * Device and path changes are refused while future grants exist (`paths_in_use`, in publishPlan).
 */
export async function publishPanelPlan(ctx: Ctx, id: string, input: { yaml: string; expectedVersion: number }, session: Session | null) {
  const actor = staffActor(session);
  if (actor.role !== "operator") throw new DomainError("forbidden");
  const record = await staffFacility(ctx, id, session);
  await lockKeys(ctx, [`plan:${record.id}`]);
  const [latest] = await ctx.tx.select({ number: planVersion.number }).from(planVersion)
    .where(eq(planVersion.facilityId, record.id)).orderBy(desc(planVersion.number)).limit(1);
  if ((latest?.number ?? 0) !== input.expectedVersion) throw new DomainError("plan_version_conflict");
  const check = checkPlanDraft(input.yaml, { templates: readPlanTemplates(), current: record.model, settingKeys: await settingKeys(ctx, record.id) });
  if (!check.ok) throw new DomainError("plan_invalid", { errors: check.errors });
  const published = await publishPlan(ctx, { schoolId: record.schoolId, facilityId: record.id, model: check.model, yaml: input.yaml, createdBy: actor.id });
  await recomputeBlocks(ctx, record.id);
  const number = input.expectedVersion + 1;
  await ctx.emit("plan.published", { planVersionId: published.planVersionId, number, changedSections: check.changedSections }, { facilityId: record.id });
  return { number, changedSections: check.changedSections };
}
