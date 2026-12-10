import { DomainError } from "@/src/core/errors";
import { PLAN_HANDBOOKS, readPlanHandbook, type PlanHandbook } from "@/src/modules/plans";
import { route } from "@/src/server/http";

/** Plan DSL documentation and the agent skill as Markdown attachments for the panel editor. */
export const GET = route({ auth: "staff", transaction: false, handler: (_input, env) => {
  const kind = env.params.kind;
  if (!Object.hasOwn(PLAN_HANDBOOKS, kind)) throw new DomainError("not_found");
  const { filename, markdown } = readPlanHandbook(kind as PlanHandbook);
  return new Response(markdown, { headers: {
    "content-type": "text/markdown; charset=utf-8",
    "content-disposition": `attachment; filename="${filename}"`,
    "x-content-type-options": "nosniff",
  } });
} });
