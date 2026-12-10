import { UpdateSettingRequestSchema } from "@/src/contracts/api";
import { putSetting } from "@/src/modules/settings";
import { route } from "@/src/server/http";
import { staffActor } from "@/src/server/panel";
import { schoolManagedFacility } from "@/src/server/school-managed-facility";
import { revalidateCatalog } from "@/src/server/catalog-cache";

const put = route({ auth: "staff", body: UpdateSettingRequestSchema, handler: async (input, ctx) => {
  const { id } = await schoolManagedFacility(ctx, ctx.params.id, ctx.session);
  return putSetting(ctx, { ...input, facilityId: id, key: ctx.params.key, actor: staffActor(ctx.session) });
} });

// Invalidate only after route() has committed the transaction.
export const PUT: typeof put = async (...args) => {
  const response = await put(...args);
  if (response.ok) revalidateCatalog();
  return response;
};
