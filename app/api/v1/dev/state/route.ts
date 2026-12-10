import { route } from "@/src/server/http";
import { devState } from "@/src/server/dev";

export const GET = route({ auth: "dev", handler: (_input, ctx) => devState(ctx.tx) });
