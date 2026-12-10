import { getSettings } from "@/src/modules/settings";
import { route } from "@/src/server/http";
import { staffActor, staffFacility } from "@/src/server/panel";

export const GET = route({ auth: "staff", handler: async (_input, ctx) => {
  await staffFacility(ctx, ctx.params.id, ctx.session);
  return { items: await getSettings(ctx, ctx.params.id, staffActor(ctx.session)) };
} });
