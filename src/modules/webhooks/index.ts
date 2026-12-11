/** Outgoing webhooks of facility plans: render with scope and secrets, guard the address, send. */
export { renderWebhookRequest, showWebhookValue, WebhookError } from "./render";
export type { OutWebhookSpec, WebhookRequest } from "./render";
export { sendWebhook, readFields } from "./send";
export type { SendDeps, SendOptions, WebhookResponse } from "./send";
export { assertPublicDestination, isPrivateAddress } from "./guard";
export type { Resolve } from "./guard";
