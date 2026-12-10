import { route } from "@/src/server/http";
import { mailbox } from "@/src/server/dev";

export const GET = route({ auth: "dev", handler: (_input, ctx) => mailbox(ctx.tx) });
