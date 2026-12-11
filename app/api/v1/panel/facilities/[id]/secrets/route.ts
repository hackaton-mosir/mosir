import { route } from "@/src/server/http";
import { panelSecrets } from "@/src/server/panel-secrets";

export const GET = route({ auth: "staff", handler: (_input, ctx) => panelSecrets(ctx, ctx.params.id, ctx.session) });
