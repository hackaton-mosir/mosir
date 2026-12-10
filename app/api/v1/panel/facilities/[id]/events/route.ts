import { DispatchFeedQuerySchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { panelEvents } from "@/src/server/panel";

export const GET = route({ auth: "staff", query: DispatchFeedQuerySchema,
  handler: (query, ctx) => panelEvents(ctx, ctx.params.id, ctx.session, query.since) });
