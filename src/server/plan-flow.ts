import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { applyFlowEdit, planFlow, type FlowEdit } from "@/src/modules/dsl";
import { staffFacility } from "./panel";
import type { Session } from "./session";

/**
 * Rules and actions of a draft as flow graphs, optionally after one edit. Nothing is saved:
 * the edited text goes back to the editor, which checks it and publishes it like typed YAML.
 */
export async function panelPlanFlow(ctx: Ctx, id: string, input: { yaml: string; edit?: FlowEdit }, session: Session | null) {
  await staffFacility(ctx, id, session);
  let yaml = input.yaml;
  if (input.edit) {
    try { yaml = applyFlowEdit(yaml, input.edit); } catch (error) {
      throw new DomainError("plan_invalid", { errors: [{ code: "yaml", line: 1, column: 1, message: (error as Error).message }] });
    }
  }
  return { yaml, ...planFlow(yaml) };
}
