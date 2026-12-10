import { AvailabilityQuerySchema } from "@/src/contracts/api";
import { freeSlots } from "@/src/modules/calendar";
import { route } from "@/src/server/http";
import { publicFacility } from "@/src/server/public";
import { availabilityDto } from "@/src/server/serialize";

export const GET = route({ auth: "public", query: AvailabilityQuerySchema, handler: async (query, ctx) => {
  const facility = await publicFacility(ctx, ctx.params.slug);
  return availabilityDto(await freeSlots(ctx, facility.id, query.from, query.days));
} });
