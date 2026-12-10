import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { BatteryRequestSchema } from "@/src/contracts/api";
import { simSetBattery } from "@/src/modules/access";
export const POST = route({ auth: "dev", body: BatteryRequestSchema, handler: async (input, ctx) => {
  await simSetBattery(ctx, routeId(ctx.params.id), input.pct);
  return new Response(null, { status: 204 });
} });
