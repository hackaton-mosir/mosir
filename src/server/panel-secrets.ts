/**
 * Panel side of facility secrets and outgoing webhooks: list and set the values a plan reads as
 * `secrets.*`, and send one webhook of the draft plan to check the integration before it goes live.
 */
import { lookup } from "node:dns/promises";
import { withCtx, type Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import type { WebhookTestResponse } from "@/src/contracts/api";
import { UNKNOWN, type HostObject, type Scope } from "@/src/modules/dsl";
import { checkPlanDraft } from "@/src/modules/plans";
import { deleteSecret, listSecrets, maskSecrets, putSecret, resolveSecrets, secretNames } from "@/src/modules/secrets";
import { renderWebhookRequest, sendWebhook, WebhookError, type WebhookRequest } from "@/src/modules/webhooks";
import { can } from "./authz";
import { rateLimit, type RequestEnv } from "./http";
import { staffActor, staffFacility } from "./panel";
import type { Session } from "./session";

export async function panelSecrets(ctx: Ctx, id: string, session: Session | null) {
  const record = await staffFacility(ctx, id, session);
  const items = await listSecrets(ctx.tx, record.id);
  return { items: items.map((item) => ({ ...item, updatedAt: item.updatedAt.toISOString() })), canEdit: can(staffActor(session), "facility.secrets.write") };
}

export async function putPanelSecret(ctx: Ctx, id: string, name: string, value: string, session: Session | null) {
  const record = await staffFacility(ctx, id, session, "facility.secrets.write");
  return putSecret(ctx, { facilityId: record.id, name, value, actorId: staffActor(session).id });
}

export async function deletePanelSecret(ctx: Ctx, id: string, name: string, session: Session | null) {
  const record = await staffFacility(ctx, id, session, "facility.secrets.write");
  await deleteSecret(ctx, { facilityId: record.id, name });
  return {};
}

const host = (values: Record<string, unknown>): HostObject => ({ host: true, get: (name) => (name in values ? values[name] : null) });

/** A made-up booking for tomorrow, so a test request carries realistic values but no customer's data. */
export function sampleScope(now: Date, facility: { name: string; address: string }, slotMinutes: number): Scope {
  const start = new Date(Math.ceil(now.getTime() / 3_600_000) * 3_600_000 + 86_400_000);
  const end = new Date(start.getTime() + slotMinutes * 60_000);
  const names: Record<string, unknown> = {
    facility: host(facility), now, today: now,
    booking: host({ start, end, date: start, price: 5000, status: "confirmed", recurring: false, part: 1, note: "Rezerwacja testowa", starts_in: start.getTime() - now.getTime() }),
    customer: host({ name: "Jan Testowy", email: "test@example.com", group: "residents", no_shows: 0 }),
    ticket: host({ code: "123456", valid_from: new Date(start.getTime() - 600_000), valid_to: new Date(end.getTime() + 300_000) }),
  };
  return { lookup: (name) => (name in names ? names[name] : UNKNOWN) };
}

const mask = (request: WebhookRequest, values: string[]): WebhookRequest => ({
  method: request.method, url: maskSecrets(request.url, values),
  headers: Object.fromEntries(Object.entries(request.headers).map(([k, v]) => [k, maskSecrets(v, values)])),
  ...(request.body === undefined ? {} : { body: maskSecrets(request.body, values) }),
});

/**
 * "Wyślij testowo": renders one outgoing webhook of the draft with a sample booking and the real
 * secrets, then sends it once. Runs outside the request transaction: the remote server may take seconds.
 */
export async function testPanelWebhook(env: RequestEnv, name: string, yaml: string): Promise<Omit<WebhookTestResponse, "serverNow">> {
  const session = env.session;
  rateLimit(`webhook-test:${session?.userId}`, 10, 60_000);
  const prepared = await withCtx({ actor: { kind: "staff", id: session!.userId }, correlationId: env.correlationId }, async (ctx) => {
    const record = await staffFacility(ctx, env.params.id, session, "facility.secrets.write");
    const check = checkPlanDraft(yaml, { current: record.model, secrets: await secretNames(ctx.tx, record.id) });
    if (!check.ok) throw new DomainError("plan_invalid", { errors: check.errors });
    const spec = check.model.dsl.webhooks[name];
    if (!spec || spec.dir !== "out") throw new DomainError("not_found");
    const secrets = await resolveSecrets(ctx.tx, record.id, spec.secrets);
    return { spec, secrets, scope: sampleScope(ctx.now, { name: check.model.name, address: check.model.address }, check.model.booking.slotMinutes) };
  });
  const values = Object.values(prepared.secrets.values);
  const failed = (error: unknown, request: WebhookRequest | null) => {
    const known = error instanceof WebhookError ? error : new WebhookError("bad_request", (error as Error).message);
    return { ok: false, request: request && mask(request, values), response: null,
      error: { code: known.code, message: maskSecrets(known.message, values), ...(known.status ? { status: known.status } : {}) } };
  };
  if (prepared.secrets.missing.length) {
    return failed(new WebhookError("missing_secret", `Brakuje sekretów w CMS-ie: ${prepared.secrets.missing.join(", ")}. Ustaw je w zakładce Integracje.`), null);
  }
  let request: WebhookRequest;
  try { request = await renderWebhookRequest(prepared.spec, prepared.scope, prepared.secrets.values); } catch (error) { return failed(error, null); }
  try {
    const response = await sendWebhook(request, prepared.spec, { timeoutMs: Math.min(prepared.spec.timeoutMs, 10_000), retry: 0, idempotencyKey: `test:${newId()}` }, {
      fetch, resolve: async (hostname) => (await lookup(hostname, { all: true })).map((entry) => entry.address),
    });
    return { ok: true, request: mask(request, values), response: { ...response, excerpt: maskSecrets(response.excerpt, values) }, error: null };
  } catch (error) {
    return failed(error, request);
  }
}
