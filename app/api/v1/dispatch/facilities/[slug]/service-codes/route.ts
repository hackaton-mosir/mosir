import { route } from "@/src/server/http";
import { ServiceCodeRequestSchema } from "@/src/contracts/api";
import { DomainError } from "@/src/core/errors";
import { issueServiceCode } from "@/src/modules/access";
import { getFacilityBySlug } from "@/src/modules/plans";

export const POST = route({ auth: "operator", body: ServiceCodeRequestSchema, handler: async (input, ctx) => {
  const facility = await getFacilityBySlug(ctx.tx, ctx.params.slug);
  if (!facility) throw new DomainError("not_found");
  const result = await issueServiceCode(ctx, { ...input, facilityId: facility.id });
  return Response.json(result, { status: 201 });
} });
