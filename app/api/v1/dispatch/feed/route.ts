import { route } from "@/src/server/http";
import { DispatchFeedQuerySchema } from "@/src/contracts/api";
import { feed } from "@/src/modules/dispatch";
export const GET = route({ auth: "operator", query: DispatchFeedQuerySchema, handler: (input, ctx) => feed(ctx, input) });
