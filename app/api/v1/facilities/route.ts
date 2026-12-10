import { FacilitiesQuerySchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { facilitiesView } from "@/src/server/public";

export const GET = route({ auth: "public", query: FacilitiesQuerySchema,
  handler: (query, ctx) => facilitiesView(ctx, query) });
