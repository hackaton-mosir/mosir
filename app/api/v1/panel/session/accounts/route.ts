import { route } from "@/src/server/http";
import { listAccounts } from "@/src/server/accounts";

export const GET = route({ auth: "dev", handler: (_input, ctx) => listAccounts(ctx.tx) });
