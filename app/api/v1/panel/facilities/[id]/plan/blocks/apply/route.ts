import { PlanBlocksApplyRequestSchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { applyPanelPlanBlocks } from "@/src/server/panel-plan";

export const POST = route({ auth: "staff", body: PlanBlocksApplyRequestSchema,
  handler: (input, ctx) => applyPanelPlanBlocks(ctx, ctx.params.id, input, ctx.session) });
