import { route } from "@/src/server/http";
import { facilityView } from "@/src/server/public";

export const GET = route({ auth: "public", handler: (_input, ctx) => facilityView(ctx, ctx.params.slug) });
