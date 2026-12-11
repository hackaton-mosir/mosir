/**
 * Rule engine of facility plans: domain events and timers → `rules` of the published plan → steps.
 *
 * Every run is a durable job (`plan.rules`), never work inside the transaction that emitted the event:
 * a rule that calls a slow webhook or fails must not roll back a payment. A failed step fails the job,
 * which the job runner retries; side effects carry idempotency keys `<run>:<rule>:<step>`.
 *
 * Supported: `booking.confirmed|started|ended|cancelled`, `<n> before|after booking`, `every <day> HH:MM`,
 * device events (`opened`, `failed`, `rang`), steps on bookings, devices, mail, alerts, webhooks,
 * actions, `if`/`choose` and a top-level `wait: <duration>`. Decisions (`booking.requested|pricing`)
 * are not wired into the booking flow yet and are skipped.
 */
import { lookup } from "node:dns/promises";
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import type { EventHandler } from "@/src/core/events";
import { logger } from "@/src/core/logger";
import { addLocalDays, instantToLocal, localToInstant } from "@/src/core/time";
import { device, occurrence, reservation } from "@/src/db/schema";
import { cancelByStaff, reservationContact } from "@/src/modules/booking";
import { remoteUnlock, ticket as accessTicket } from "@/src/modules/access";
import {
  evaluate, parseExpr, renderTemplate, parseTemplate, truthy, UNKNOWN,
  type DslModel, type HostObject, type RuleSpec, type Scope, type Step,
} from "@/src/modules/dsl";
import { reservationScope, runDslMailStep } from "@/src/modules/notify";
import { getFacilityById, type FacilityRecord } from "@/src/modules/plans";
import { resolveSecrets } from "@/src/modules/secrets";
import { renderWebhookRequest, sendWebhook, showWebhookValue, WebhookError, type OutWebhookSpec } from "@/src/modules/webhooks";

const ZONE = "Europe/Warsaw";
/** Device events of the system → DSL event names. */
const DEVICE_EVENTS = { "lock.opened": "opened", "credentials.rejected": "failed", "intercom.called": "rang" } as const;

type RunPayload = {
  facilityId: string;
  /** Which rules: an event trigger, one relative/every rule by index, or a resumed run after `wait`. */
  match: { k: "event"; object: string; event: string } | { k: "rule"; index: number; planVersionId: string };
  reservationId?: string | null;
  occurrenceId?: string | null;
  event?: Record<string, unknown>;
  /** Top-level step to start from (after a `wait`). */
  from?: number;
  run: string;
};

const host = (values: Record<string, unknown>): HostObject => ({ host: true, get: (name) => (name in values ? values[name] : null) });

// ---------------------------------------------------------------- triggers

async function enqueue(ctx: Ctx, payload: RunPayload, runAt = ctx.now, dedupeKey?: string) {
  await ctx.schedule({ type: "plan.rules", payload: payload as unknown as Record<string, unknown>, runAt, dedupeKey: dedupeKey ?? `plan-rules:${payload.run}` });
}

async function dslOf(ctx: Ctx, facilityId: string): Promise<{ record: FacilityRecord; dsl: DslModel } | null> {
  const record = await getFacilityById(ctx.tx, facilityId);
  const dsl = record?.model.dsl;
  return record && dsl?.rules?.length ? { record, dsl } : null;
}

async function bookingEvent(ctx: Ctx, reservationId: string, event: string, occurrenceId: string | null, run: string) {
  const [row] = await ctx.tx.select({ facilityId: reservation.facilityId }).from(reservation).where(eq(reservation.id, reservationId));
  if (!row || !(await dslOf(ctx, row.facilityId))) return;
  await enqueue(ctx, { facilityId: row.facilityId, match: { k: "event", object: "booking", event }, reservationId, occurrenceId, run });
}

/** Timers tied to occurrences: `booking.started` and every relative rule. Stale ones check the occurrence when they fire. */
async function scheduleOccurrenceTimers(ctx: Ctx, reservationId: string) {
  const [row] = await ctx.tx.select({ facilityId: reservation.facilityId }).from(reservation).where(eq(reservation.id, reservationId));
  if (!row) return;
  const found = await dslOf(ctx, row.facilityId);
  if (!found) return;
  const items = await ctx.tx.select().from(occurrence).where(and(eq(occurrence.reservationId, reservationId), eq(occurrence.status, "active")));
  for (const item of items) {
    if (found.dsl.rules.some((r) => r.trigger.k === "event" && r.trigger.object === "booking" && r.trigger.event === "started") && item.startsAt > ctx.now) {
      const run = `started:${item.id}`;
      await enqueue(ctx, { facilityId: row.facilityId, match: { k: "event", object: "booking", event: "started" }, reservationId, occurrenceId: item.id, run }, item.startsAt);
    }
    for (const [index, rule] of found.dsl.rules.entries()) {
      if (rule.trigger.k !== "relative") continue;
      const at = new Date(rule.trigger.dir === "before" ? item.startsAt.getTime() - rule.trigger.ms : item.endsAt.getTime() + rule.trigger.ms);
      if (at < ctx.now) continue;
      const run = `rel:${item.id}:${index}`;
      await enqueue(ctx, { facilityId: row.facilityId, match: { k: "rule", index, planVersionId: found.record.planVersionId }, reservationId, occurrenceId: item.id, run }, at);
    }
  }
}

/** Next run of each `every` rule; each run schedules the following one. */
async function scheduleEvery(ctx: Ctx, facilityId: string) {
  const found = await dslOf(ctx, facilityId);
  if (!found) return;
  for (const [index, rule] of found.dsl.rules.entries()) {
    if (rule.trigger.k !== "every") continue;
    const today = instantToLocal(ctx.now, ZONE).date;
    for (let d = 0; d <= 7; d++) {
      const date = addLocalDays(today, d);
      const weekday = ((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;
      if (!rule.trigger.days.includes(weekday)) continue;
      const at = localToInstant(date, rule.trigger.time, ZONE);
      if (at <= ctx.now) continue;
      const run = `every:${found.record.planVersionId}:${index}:${date}`;
      await enqueue(ctx, { facilityId, match: { k: "rule", index, planVersionId: found.record.planVersionId }, run }, at);
      break;
    }
  }
}

const onConfirmed: EventHandler<"reservation.confirmed"> = async (ctx, { reservationId }, event) => {
  await bookingEvent(ctx, reservationId, "confirmed", null, `confirmed:${reservationId}:${event.id}`);
  await scheduleOccurrenceTimers(ctx, reservationId);
};
const onRebooked: EventHandler<"occurrence.rebooked"> = async (ctx, { reservationId }) => { await scheduleOccurrenceTimers(ctx, reservationId); };
const onCancelled: EventHandler<"reservation.cancelled"> = async (ctx, { reservationId }, event) => {
  await bookingEvent(ctx, reservationId, "cancelled", null, `cancelled:${reservationId}:${event.id}`);
};
const onEnded: EventHandler<"occurrence.ended"> = async (ctx, { reservationId, occurrenceId }) => {
  await bookingEvent(ctx, reservationId, "ended", occurrenceId, `ended:${occurrenceId}`);
};
const onPublished: EventHandler<"plan.published"> = async (ctx, _payload, event) => { if (event.facilityId) await scheduleEvery(ctx, event.facilityId); };

function deviceHandler(type: keyof typeof DEVICE_EVENTS): EventHandler<keyof typeof DEVICE_EVENTS> {
  return async (ctx, payload, event) => {
    const deviceId = (payload as { deviceId: string }).deviceId;
    // Opened by a rule's own step: no rule reacts, or two rules could open each other forever.
    if ((payload as { operatorId?: string }).operatorId === "plan") return;
    const [row] = await ctx.tx.select({ facilityId: device.facilityId, name: device.name }).from(device).where(eq(device.id, deviceId));
    if (!row || !(await dslOf(ctx, row.facilityId))) return;
    await enqueue(ctx, { facilityId: row.facilityId, match: { k: "event", object: row.name, event: DEVICE_EVENTS[type] },
      event: { ...(payload as Record<string, unknown>), at: event.occurredAt }, run: `device:${event.id}` });
  };
}

// ---------------------------------------------------------------- run

type Env = {
  ctx: Ctx; record: FacilityRecord; dsl: DslModel; rule: RuleSpec; reservationId: string | null;
  scope: Scope; /** Values set while running: webhook responses, `error`. */ locals: Record<string, unknown>; key: string;
};

async function runJob(ctx: Ctx, input: Record<string, unknown>) {
  const payload = input as unknown as RunPayload;
  const found = await dslOf(ctx, payload.facilityId);
  if (!found) return;
  const { record, dsl } = found;
  if (payload.occurrenceId) {
    // Timers outlive changes: a cancelled or moved term runs nothing.
    const [item] = await ctx.tx.select({ status: occurrence.status }).from(occurrence).where(eq(occurrence.id, payload.occurrenceId));
    const ended = payload.match.k === "event" && payload.match.event === "ended";
    if (!item || (item.status !== "active" && !(ended && item.status === "completed"))) return;
  }
  let rules: [number, RuleSpec][];
  if (payload.match.k === "rule") {
    // A new plan version replaces timers; runs of the old one stop here.
    if (payload.match.planVersionId !== record.planVersionId) return;
    const rule = dsl.rules[payload.match.index];
    rules = rule ? [[payload.match.index, rule]] : [];
    if (rule?.trigger.k === "every" && payload.from === undefined) await scheduleEvery({ ...ctx, now: new Date(ctx.now.getTime() + 60_000) }, payload.facilityId);
  } else {
    const { object, event } = payload.match;
    rules = [...dsl.rules.entries()].filter(([, r]) => r.trigger.k === "event" && r.trigger.object === object && r.trigger.event === event);
  }
  for (const [index, rule] of rules) {
    const locals: Record<string, unknown> = {};
    const scope = await scopeFor(ctx, record, dsl, payload.reservationId ?? null, payload.event, locals);
    const env: Env = { ctx, record, dsl, rule, reservationId: payload.reservationId ?? null, scope, locals, key: `${payload.run}:${index}` };
    if (payload.from === undefined && rule.if && !truthy(await evaluate(parseExpr(rule.if), scope))) continue;
    const from = payload.from ?? 0;
    for (let i = from; i < rule.steps.length; i++) {
      const step = rule.steps[i];
      if (step.k === "wait" && step.ms !== undefined) {
        await enqueue(ctx, { ...payload, match: { k: "rule", index, planVersionId: record.planVersionId }, from: i + 1, run: `${payload.run}:${index}:w${i}` },
          new Date(ctx.now.getTime() + step.ms));
        break;
      }
      await runStep(env, step, `${i}`);
    }
    logger.info("plan.rule.ran", { facilityId: record.id, rule: rule.name, run: payload.run });
  }
}

async function scopeFor(ctx: Ctx, record: FacilityRecord, dsl: DslModel, reservationId: string | null, event: Record<string, unknown> | undefined, locals: Record<string, unknown>): Promise<Scope> {
  const names: Record<string, unknown> = { event: event ? host(event) : null, facility: host({ name: record.model.name, address: record.model.address }), now: ctx.now, today: ctx.now };
  for (const [name, field] of Object.entries(dsl.fields)) names[name] = field.default;
  for (const name of Object.keys(dsl.devices)) names[name] = host({});
  names.bookings = bookingsHost(ctx, record.id);
  let booking: Scope | null = null;
  if (reservationId) {
    const contact = await reservationContact(ctx.tx, reservationId).catch(() => null);
    if (contact) {
      const pass = await accessTicket(ctx.tx, reservationId);
      const [row] = await ctx.tx.select({ status: reservation.status }).from(reservation).where(eq(reservation.id, reservationId));
      booking = reservationScope({
        email: contact.email, shortCode: contact.shortCode, amount: contact.amount, facilityName: contact.facility.name, address: contact.facility.address,
        facilityId: contact.facility.id, recurring: contact.recurring, cancelReason: contact.cancelReason,
        occurrences: contact.occurrences.filter((o) => o.status === "active" || o.status === "completed").map((o) => ({ start: o.startsAt.toISOString(), end: o.endsAt.toISOString() })),
      }, pass ? { pin: pass.pin, windows: pass.windows, entryPath: pass.entryPath } : null, ctx.now);
      names.booking_status = row?.status ?? null;
    }
  }
  return {
    lookup: (name) => {
      if (name in locals) return locals[name];
      if (booking && ["booking", "customer", "ticket"].includes(name)) return booking.lookup(name);
      return name in names ? names[name] : UNKNOWN;
    },
  };
}

/** `bookings.where(date = today, status = confirmed, …)`: count, any, first; cancel runs as a step. */
function bookingsHost(ctx: Ctx, facilityId: string): HostObject {
  return {
    host: true,
    call: async (method, args) => {
      if (method !== "where") return null;
      const ids = await matching(ctx, facilityId, args.named);
      return host({ count: ids.length, any: ids.length > 0, first: ids[0] ?? null, ids });
    },
  };
}

async function matching(ctx: Ctx, facilityId: string, filters: Record<string, unknown>): Promise<string[]> {
  let from = new Date(ctx.now.getTime() - 366 * 86_400_000); let to = new Date(ctx.now.getTime() + 366 * 86_400_000);
  const date = filters.date instanceof Date ? instantToLocal(filters.date, ZONE).date : typeof filters.date === "string" ? filters.date : null;
  if (date) { from = localToInstant(date, "00:00", ZONE); to = localToInstant(addLocalDays(date, 1), "00:00", ZONE); }
  if (filters.from instanceof Date) from = filters.from;
  if (filters.to instanceof Date) to = filters.to;
  const status = typeof filters.status === "string" ? filters.status : null;
  const rows = await ctx.tx.select({ id: reservation.id, status: reservation.status, email: reservation.email, occurrenceStatus: occurrence.status })
    .from(reservation).innerJoin(occurrence, eq(occurrence.reservationId, reservation.id))
    .where(and(eq(reservation.facilityId, facilityId), gte(occurrence.startsAt, from), lt(occurrence.startsAt, to),
      inArray(reservation.status, ["held", "confirmed", "completed", "cancelled"])));
  // `customer = customer` compares by e-mail; the rule's customer is a host object.
  const raw = filters.customer;
  const customer = raw && typeof raw === "object" && (raw as HostObject).get ? await (raw as HostObject).get!("email") : raw;
  return [...new Set(rows.filter((r) => {
    if (status === "ended") return r.occurrenceStatus === "completed";
    if (status === "cancelled") return r.status === "cancelled";
    if (status) return r.status === status;
    return r.status !== "cancelled" && r.occurrenceStatus !== "cancelled";
  }).filter((r) => !customer || r.email === customer).map((r) => r.id))];
}

const text = async (env: Env, source: string | undefined) => (source === undefined ? "" : renderTemplate(parseTemplate(source), env.scope, {
  filter: (_n, v) => v, show: showWebhookValue, embed: () => "",
}));

async function runSteps(env: Env, steps: Step[], path: string) {
  for (const [i, step] of steps.entries()) await runStep(env, step, `${path}.${i}`);
}

async function runStep(env: Env, step: Step, path: string): Promise<void> {
  const { ctx } = env;
  switch (step.k) {
    case "if": {
      const yes = truthy(await evaluate(parseExpr(step.cond), env.scope));
      return runSteps(env, yes ? step.then : step.otherwise, `${path}.${yes ? "t" : "o"}`);
    }
    case "choose": {
      for (const [b, branch] of step.branches.entries()) if (truthy(await evaluate(parseExpr(branch.cond), env.scope))) return runSteps(env, branch.steps, `${path}.c${b}`);
      return runSteps(env, step.otherwise, `${path}.e`);
    }
    case "wait": logger.warn("plan.rule.wait_skipped", { rule: env.rule.name, reason: "wait only at the top level of do, with a duration" }); return;
    case "set": logger.warn("plan.rule.set_skipped", { rule: env.rule.name, values: Object.keys(step.values) }); return;
    case "call": break;
  }
  const key = `${env.key}:${path}`;
  // The dispatcher panel's alert types are a closed list of device problems; a rule's alert goes out as mail.
  const mailStep = step.target === "dispatcher" && step.method === "alert" ? { ...step, method: "notify" } : step;
  if (await runDslMailStep(ctx, mailStep, { model: env.dsl, facilityId: env.record.id, reservationId: env.reservationId, scope: env.scope, key })) return;

  const kind = env.dsl.devices[step.target] ? "device" : env.dsl.webhooks[step.target] ? "webhook" : env.dsl.actions[step.target] ? "action"
    : env.dsl.spaces[step.target] ? "space" : step.target;
  if (kind === "device") {
    const [row] = await ctx.tx.select({ id: device.id }).from(device).where(and(eq(device.facilityId, env.record.id), eq(device.name, step.target)));
    if (!row) throw new Error(`Urządzenie „${step.target}” nie istnieje w obiekcie`);
    if (["open", "pass"].includes(step.method)) { await remoteUnlock(ctx, row.id, `Reguła: ${env.rule.name}`, "plan"); return; }
    logger.warn("plan.rule.device_method_unsupported", { device: step.target, method: step.method });
    return;
  }
  if (kind === "webhook") return sendStep(env, step.target, key, path);
  if (kind === "action") return runSteps(env, env.dsl.actions[step.target].steps, `${path}.a`);
  if (step.target === "booking") {
    if (!env.reservationId) throw new Error("booking: brak rezerwacji w kontekście reguły");
    if (step.method === "cancel") { await cancelOnce(ctx, env.reservationId, (await text(env, step.args.reason)) || `Reguła: ${env.rule.name}`); return; }
  }
  if (step.target.startsWith("bookings.where(") && step.method === "cancel") {
    const query = await evaluate(parseExpr(step.target), env.scope) as HostObject | null;
    const ids = ((query?.get?.("ids")) ?? []) as string[];
    for (const id of ids) await cancelOnce(ctx, id, (await text(env, step.args.reason)) || `Reguła: ${env.rule.name}`);
    return;
  }
  logger.warn("plan.rule.step_unsupported", { rule: env.rule.name, step: `${step.target}.${step.method}`, args: Object.keys(step.args) });
}

async function cancelOnce(ctx: Ctx, reservationId: string, reason: string) {
  const [row] = await ctx.tx.select({ status: reservation.status }).from(reservation).where(eq(reservation.id, reservationId));
  if (row?.status !== "confirmed") return;
  await cancelByStaff(ctx, reservationId, { reason });
}

/** `- nazwa.send`: response fields become `nazwa.pole`; on failure `on_error` runs with `error`, or the step fails. */
async function sendStep(env: Env, name: string, key: string, path: string) {
  const spec = env.dsl.webhooks[name] as OutWebhookSpec;
  try {
    const { values, missing } = await resolveSecrets(env.ctx.tx, env.record.id, spec.secrets ?? []);
    if (missing.length) throw new WebhookError("missing_secret", `Brakuje sekretów: ${missing.join(", ")}`);
    const request = await renderWebhookRequest(spec, env.scope, values);
    const response = await sendWebhook(request, spec, { timeoutMs: spec.timeoutMs, retry: spec.retry, idempotencyKey: key }, {
      fetch, resolve: async (hostname) => (await lookup(hostname, { all: true })).map((entry) => entry.address),
    });
    env.locals[name] = host(response.fields);
  } catch (error) {
    const message = (error as Error).message;
    logger.warn("plan.webhook.failed", { facilityId: env.record.id, webhook: name, error: message });
    if (!spec.onError.length) {
      await runDslMailStep(env.ctx, { target: "dispatcher", method: "notify", args: { text: `Webhook ${name} (reguła „${env.rule.name}”) nie zadziałał: ${message.replace(/[{}%]/g, "")}` } },
        { model: env.dsl, facilityId: env.record.id, reservationId: env.reservationId, scope: env.scope, key: `${key}:err` });
      return;
    }
    env.locals.error = message;
    await runSteps(env, spec.onError, `${path}.err`);
  }
}

export const planRulesModule = {
  name: "plan-rules",
  events: {
    "reservation.confirmed": onConfirmed,
    "reservation.cancelled": onCancelled,
    "occurrence.ended": onEnded,
    "occurrence.rebooked": onRebooked,
    "plan.published": onPublished,
    "lock.opened": deviceHandler("lock.opened"),
    "credentials.rejected": deviceHandler("credentials.rejected"),
    "intercom.called": deviceHandler("intercom.called"),
  },
  jobs: { "plan.rules": runJob },
};
