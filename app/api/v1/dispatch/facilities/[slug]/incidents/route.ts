import { route } from "@/src/server/http";
import { facilityDamageHistory } from "@/src/server/incidents";
export const GET = route({ auth: "staff", handler: (_input, ctx) => facilityDamageHistory(ctx, ctx.params.slug, ctx.session) });
