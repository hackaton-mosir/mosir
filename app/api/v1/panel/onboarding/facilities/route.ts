import { withCtx } from "@/src/core/ctx";
import { FacilityInput } from "@/src/contracts/staff";
import { route } from "@/src/server/http";
import { addFacility } from "@/src/server/onboarding";
import { revalidateCatalog } from "@/src/server/catalog-cache";
export const POST = route({ auth: { permission: "facility.onboard" }, body: FacilityInput, transaction: false, handler: async (input, env) => {
  const result = await withCtx({ actor: { kind: "staff", id: env.session!.userId }, correlationId: env.correlationId }, ctx => addFacility(ctx, input));
  revalidateCatalog(); return result;
} });
