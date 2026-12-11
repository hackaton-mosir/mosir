import { PutSecretRequestSchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { deletePanelSecret, putPanelSecret } from "@/src/server/panel-secrets";

export const PUT = route({ auth: { permission: "facility.secrets.write" }, body: PutSecretRequestSchema,
  handler: (input, ctx) => putPanelSecret(ctx, ctx.params.id, ctx.params.name, input.value, ctx.session) });

export const DELETE = route({ auth: { permission: "facility.secrets.write" },
  handler: (_input, ctx) => deletePanelSecret(ctx, ctx.params.id, ctx.params.name, ctx.session) });
