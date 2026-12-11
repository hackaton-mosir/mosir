import { PlanBlocksRequestSchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { panelPlanBlocks } from "@/src/server/panel-plan";

export const POST = route({ auth: "staff", body: PlanBlocksRequestSchema,
  handler: (input, ctx) => panelPlanBlocks(ctx, ctx.params.id, input.yaml, ctx.session) });
