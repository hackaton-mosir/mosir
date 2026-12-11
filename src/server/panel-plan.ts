import { desc, eq } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { lockKeys } from "@/src/core/locks";
import { planVersion } from "@/src/db/schema";
import { recomputeBlocks } from "@/src/modules/calendar";
import { applyBlocks, blockIssues, planBlocks, type BlockWorkspace } from "@/src/modules/dsl";
import { checkPlanDraft, planDictionary, planVersions, publishPlan, summarizePlan } from "@/src/modules/plans";
import { staffActor, staffFacility } from "./panel";
import type { Session } from "./session";

/** Current plan, history and the DSL vocabulary for the panel editor. Read-only for schools. */
export async function panelPlan(ctx: Ctx, id: string, session: Session | null) {
  const actor = staffActor(session);
  const record = await staffFacility(ctx, id, session);
  const versions = await planVersions(ctx.tx, record.id);
  // A facility exists only with a published plan (facility_current_plan_fk), so there is always one in force.
  const current = versions.find((version) => version.status === "published")!;
  return {
    facilityId: record.id, canPublish: actor.role === "operator", current, versions,
    template: null, summary: summarizePlan(record.model), dictionary: planDictionary(),
  };
}

/** "Sprawdź": pure validation, nothing is written. */
export async function checkPanelPlan(ctx: Ctx, id: string, yaml: string, session: Session | null) {
  const record = await staffFacility(ctx, id, session);
  const check = checkPlanDraft(yaml, { current: record.model });
  return { ok: check.ok, errors: check.errors, warnings: check.warnings, changedSections: check.changedSections,
    summary: check.ok ? summarizePlan(check.model) : null };
}

/** Rules and actions of a draft as blocks, or the place in the text that must be fixed first. */
export async function panelPlanBlocks(ctx: Ctx, id: string, yaml: string, session: Session | null) {
  await staffFacility(ctx, id, session);
  return planBlocks(yaml);
}

/** Writes edited blocks into the draft and checks the result; problems are put on the blocks they are about. */
export async function applyPanelPlanBlocks(ctx: Ctx, id: string, input: { yaml: string; workspace: BlockWorkspace }, session: Session | null) {
  const record = await staffFacility(ctx, id, session);
  const opened = planBlocks(input.yaml);
  if (!opened.ok) throw new DomainError("plan_invalid", { errors: [{ code: "dsl", line: opened.line, column: opened.column, message: opened.message }] });
  const applied = applyBlocks(input.yaml, input.workspace);
  const check = checkPlanDraft(applied.yaml, { current: record.model });
  const problems = [...check.errors, ...check.warnings].map((e) => ({ line: e.line, column: e.column, message: e.message, severity: e.code === "warning" ? "warning" as const : "error" as const }));
  return { yaml: applied.yaml, ok: check.ok, errors: check.errors, warnings: check.warnings, changedSections: check.changedSections,
    summary: check.ok ? summarizePlan(check.model) : null, issues: blockIssues(applied, problems) };
}

/**
 * "Opublikuj": new immutable plan version, calendar blocks recomputed in the same transaction.
 * Device and path changes are refused while future grants exist (`paths_in_use`, in publishPlan).
 */
export async function publishPanelPlan(ctx: Ctx, id: string, input: { yaml: string; expectedVersion: number }, session: Session | null) {
  const actor = staffActor(session); // operators only: enforced by the route (auth: "operator")
  const record = await staffFacility(ctx, id, session);
  await lockKeys(ctx, [`plan:${record.id}`]);
  const [latest] = await ctx.tx.select({ number: planVersion.number }).from(planVersion)
    .where(eq(planVersion.facilityId, record.id)).orderBy(desc(planVersion.number)).limit(1);
  if (latest!.number !== input.expectedVersion) throw new DomainError("plan_version_conflict");
  const check = checkPlanDraft(input.yaml, { current: record.model });
  if (!check.ok) throw new DomainError("plan_invalid", { errors: check.errors });
  const published = await publishPlan(ctx, { schoolId: record.schoolId, facilityId: record.id, model: check.model, yaml: input.yaml, createdBy: actor.id });
  await recomputeBlocks(ctx, record.id);
  const number = input.expectedVersion + 1;
  await ctx.emit("plan.published", { planVersionId: published.planVersionId, number, changedSections: check.changedSections }, { facilityId: record.id });
  return { number, changedSections: check.changedSections };
}
