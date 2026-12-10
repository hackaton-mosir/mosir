import { UpdateSettingRequestSchema } from "@/src/contracts/api";
import { putSetting } from "@/src/modules/settings";
import { route } from "@/src/server/http";
import { staffActor, staffFacility } from "@/src/server/panel";

export const PUT = route({ auth: "staff", body: UpdateSettingRequestSchema, handler: async (input, ctx) => {
  await staffFacility(ctx, ctx.params.id, ctx.session);
  return putSetting(ctx, { ...input, facilityId: ctx.params.id, key: ctx.params.key, actor: staffActor(ctx.session) });
} });
