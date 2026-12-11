import { compileDsl, type DslError } from "@/src/modules/dsl";
import { toFacilityModel } from "./bridge";
import type { LoadPlanOptions, LoadPlanResult, PlanError } from "./types";

const toPlanError = (e: DslError): PlanError => ({ code: e.severity === "warning" ? "warning" : "dsl", line: e.line, column: e.column, message: e.message });

/** Plan text (DSL) + facility card from the CMS → runtime model. Errors carry line and column. */
export function loadPlan(yaml: string, { card, seed, secrets }: LoadPlanOptions): LoadPlanResult {
  const result = compileDsl(yaml, secrets ? { secrets } : {});
  const warnings = result.warnings.map(toPlanError);
  if (!result.ok) return { ok: false, errors: result.errors.map(toPlanError), warnings };
  return { ok: true, model: toFacilityModel(result.model, card, seed), warnings };
}
