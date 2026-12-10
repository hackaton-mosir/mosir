import { route } from "@/src/server/http";
import { overview } from "@/src/modules/dispatch";
export const GET = route({ auth: "operator", handler: (_input, ctx) => overview(ctx) });
