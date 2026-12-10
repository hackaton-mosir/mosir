import { route } from "@/src/server/http";
import { SimDevicesQuerySchema } from "@/src/contracts/api";
import { simDevices } from "@/src/modules/access";
export const GET = route({ auth: "dev", query: SimDevicesQuerySchema, handler: async (input, ctx) => ({
  serverNow: ctx.now.toISOString(), devices: await simDevices(ctx.tx, input.facility),
}) });
