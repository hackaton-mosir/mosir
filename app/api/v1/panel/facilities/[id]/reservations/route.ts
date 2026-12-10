import { WeekViewQuerySchema } from "@/src/contracts/api";
import { weekView } from "@/src/modules/booking";
import { route } from "@/src/server/http";
import { staffFacility } from "@/src/server/panel";

export const GET = route({ auth: "staff", query: WeekViewQuerySchema.refine((query) => query.to > query.from), handler: async (query, ctx) => {
  const { id } = await staffFacility(ctx, ctx.params.id, ctx.session);
  return weekView(ctx, id, query.from, query.to);
} });
