import { UpdateSettingRequestSchema } from "@/src/contracts/api";
import { putSetting } from "@/src/modules/settings";
import { route } from "@/src/server/http";
import { staffActor, staffFacility } from "@/src/server/panel";
import { revalidateCatalog } from "@/lib/portal/catalog";

const put = route({ auth: "staff", body: UpdateSettingRequestSchema, handler: async (input, ctx) => {
  const { id } = await staffFacility(ctx, ctx.params.id, ctx.session);
  return putSetting(ctx, { ...input, facilityId: id, key: ctx.params.key, actor: staffActor(ctx.session) });
} });

// Invalidate only after route() has committed the transaction.
export const PUT: typeof put = async (...args) => {
  const response = await put(...args);
  if (response.ok) revalidateCatalog();
  return response;
};
