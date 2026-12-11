import { routeId } from "@/src/server/dispatch-routes";
import { z } from "zod";
import { withCtx } from "@/src/core/ctx";
import { route } from "@/src/server/http";
import { setFacilityDisabled } from "@/src/server/onboarding";
import { revalidateCatalog } from "@/src/server/catalog-cache";
export const PATCH = route({ auth: { permission: "facility.onboard" }, body: z.object({ disabled: z.boolean() }).strict(), transaction: false,
  handler: async ({ disabled }, env) => {
    const id = routeId(env.params.id);
    await withCtx({ actor: { kind: "staff", id: env.session!.userId }, correlationId: env.correlationId }, ctx => setFacilityDisabled(ctx, id, disabled));
    revalidateCatalog(); return {};
  } });
