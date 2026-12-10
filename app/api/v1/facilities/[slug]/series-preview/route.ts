import { SeriesPreviewRequestSchema } from "@/src/contracts/api";
import { seriesPreview } from "@/src/modules/booking";
import { route } from "@/src/server/http";

export const POST = route({ auth: "public", body: SeriesPreviewRequestSchema,
  handler: (input, ctx) => seriesPreview(ctx, ctx.params.slug, input) });
