import { UpdateSettingRequestSchema } from "@/src/contracts/api";
import { putSetting } from "@/src/modules/settings";
import { route } from "@/src/server/http";
import { staffActor, staffFacility } from "@/src/server/panel";
import { revalidateCatalog } from "@/src/server/catalog-cache";

const put = route({ auth: { permission: "facility.settings.write" }, body: UpdateSettingRequestSchema, handler: async (input, ctx) => {
  const { id } = await staffFacility(ctx, ctx.params.id, ctx.session, "facility.settings.write");
  return putSetting(ctx, { ...input, facilityId: id, key: ctx.params.key, actor: staffActor(ctx.session) });
} });

// Invalidate only after route() has committed the transaction.
export const PUT: typeof put = async (...args) => {
  const response = await put(...args);
  if (response.ok) revalidateCatalog();
  return response;
};
