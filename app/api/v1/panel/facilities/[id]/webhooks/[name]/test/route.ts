import { WebhookTestRequestSchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { testPanelWebhook } from "@/src/server/panel-secrets";

// No outer transaction: the remote server may take seconds to answer.
export const POST = route({ auth: { permission: "facility.secrets.write" }, body: WebhookTestRequestSchema, transaction: false,
  handler: (input, env) => testPanelWebhook(env, env.params.name, input.yaml) });
