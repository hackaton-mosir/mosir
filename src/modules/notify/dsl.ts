/**
 * E-mail side of the facility DSL. Every message a plan sends — overridden default messages
 * (`messages: ticket/reminder/cancelled`) and the methods `customer.notify`, `admin.notify`,
 * `dispatcher.notify` and `ticket.resend` — goes through the notify transport (Resend / dev inbox).
 *
 * The rule interpreter calls `runDslMailStep` for a `call` step; it passes its own scope (booking,
 * customer, ticket, …) and the step idempotency key `<event>:<rule>:<step>`.
 */
import { and, eq } from "drizzle-orm";
import { formatAmount, formatDateRange, formatDay, formatTime } from "@/lib/format";
import type { Ctx } from "@/src/core/ctx";
import { getEnv } from "@/src/core/env";
import { logger } from "@/src/core/logger";
import { facility, staffUser } from "@/src/db/schema";
import {
  DEFAULT_MESSAGES, evaluate, isHost, parseTemplate, renderTemplate, UNKNOWN,
  type DslModel, type ExprArg, type HostObject, type MessageSpec, type RenderHooks, type Scope,
} from "@/src/modules/dsl";
import { appendToLayout, escapeHtml, inlineHtml, mailLayout } from "./html";
import { getManageTokenProvider, getMailTransport, reservationContact, reservationTicket, type ReservationContact, type Ticket } from "./providers";
import { enqueueMail } from "./queue";
import type { MailKind } from "./templates";

// ---------------------------------------------------------------- rendering

/** What templates can't compute themselves. `link` resolves `@link`/`@button`/`@qr(metoda)` targets. */
export type MessageExtras = {
  link?: (target: ExprArg) => Promise<string | null> | string | null;
  /** Fallback target for buttons until per-method action links exist: the reservation's manage page. */
  manageUrl?: string;
  dates?: { start: string; end: string }[];
  facilityName?: string;
  address?: string;
};
export type RenderedMessage = { subject: string; body: string; html: string };

const blank = (v: unknown) => v === null || v === undefined || v === UNKNOWN || v === "";
function toIso(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString();
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v))) return new Date(v).toISOString();
  return null;
}
export function showValue(v: unknown): string {
  if (blank(v) || isHost(v) || typeof v === "symbol") return "";
  const iso = toIso(v);
  if (iso) return `${formatDay(iso)}, ${formatTime(iso)}`;
  if (typeof v === "boolean") return v ? "tak" : "nie";
  if (Array.isArray(v)) return v.map(showValue).filter(Boolean).join(", ");
  if (typeof v === "object") return "";
  return String(v);
}
function applyFilter(name: string, value: unknown, args: unknown[]): unknown {
  switch (name) {
    case "date": { const iso = toIso(value); return iso ? formatDay(iso) : value; }
    case "time": { const iso = toIso(value); return iso ? formatTime(iso) : value; }
    /** Amounts in the engine are grosze, like everywhere else in the system. */
    case "money": return typeof value === "number" && Number.isFinite(value) ? formatAmount(Math.round(value)) : value;
    case "upper": return showValue(value).toUpperCase();
    case "lower": return showValue(value).toLowerCase();
    case "default": return blank(value) ? args[0] ?? "" : value;
    default: return value;
  }
}

type Block = { text: string; html: string };
const MARK = /\u0000(\d+)\u0000/g;
const button = (label: string, href: string) =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;background:#0f5132;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px;margin:4px 0">${escapeHtml(label)}</a>`;
const big = (value: string, size: number) =>
  `<div style="font:700 ${size}px/1.2 'Courier New',monospace;letter-spacing:${size / 5}px;padding:8px 0">${escapeHtml(value)}</div>`;
const gcalStamp = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");

async function embed(name: string, args: ExprArg[], scope: Scope, extras: MessageExtras, mark: (b: Block) => string): Promise<string> {
  const value = async (i: number) => (args[i] ? evaluate(args[i].value, scope) : null);
  const target = async (arg: ExprArg | undefined) => ((arg && extras.link ? await extras.link(arg) : null) ?? extras.manageUrl ?? null);
  const address = extras.address ?? "";
  switch (name) {
    case "code": case "barcode": {
      const v = showValue(await value(0));
      return v ? mark({ text: v, html: big(v, name === "code" ? 28 : 20) }) : "";
    }
    case "qr": {
      // A value (`ticket.code`) is shown as text; a method (`furtka.open`) evaluates to nothing and becomes a link.
      const v = await value(0);
      if (!blank(v) && (typeof v === "string" || typeof v === "number")) return mark({ text: String(v), html: big(String(v), 20) });
      const href = await target(args[0]);
      return href ? mark({ text: href, html: `<a href="${escapeHtml(href)}">${escapeHtml(href)}</a>` }) : "";
    }
    case "link": {
      const href = await target(args[0]);
      return href ? mark({ text: href, html: `<a href="${escapeHtml(href)}">${escapeHtml(href)}</a>` }) : "";
    }
    case "button": {
      const label = showValue(await value(0)) || "Otwórz";
      const href = await target(args[1]);
      return mark(href ? { text: `${label}: ${href}`, html: button(label, href) } : { text: label, html: `<strong>${escapeHtml(label)}</strong>` });
    }
    case "divider": return mark({ text: "──────────", html: `<hr style="border:0;border-top:1px solid #dde2dc;margin:16px 0">` });
    case "dates": {
      const lines = (extras.dates ?? []).map((d) => formatDateRange(d.start, d.end));
      return lines.length ? mark({ text: `\n${lines.join("\n")}`, html: `<br>${lines.map(escapeHtml).join("<br>")}` }) : "";
    }
    case "map": {
      if (!address) return "";
      const href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
      return mark({ text: `${address}: ${href}`, html: `<a href="${escapeHtml(href)}">📍 ${escapeHtml(address)}</a>` });
    }
    case "calendar": {
      const first = extras.dates?.[0];
      if (!first) return "";
      const href = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(extras.facilityName ?? "Rezerwacja")}`
        + `&dates=${gcalStamp(first.start)}/${gcalStamp(first.end)}${address ? `&location=${encodeURIComponent(address)}` : ""}`;
      return mark({ text: `Dodaj do kalendarza: ${href}`, html: `<a href="${escapeHtml(href)}">📅 Dodaj do kalendarza</a>` });
    }
    // @photo and @wallet need the gallery and wallet passes; until then they render nothing.
    default: return "";
  }
}

const tidy = (text: string) => text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/**
 * Renders a plan message (`{{ }}`, `{% if %}`, `@wstawki`) once, then emits plain text and HTML.
 * Embeds leave markers, so template text is HTML-escaped while embeds keep their own markup.
 */
export async function renderDslMessage(spec: MessageSpec, scope: Scope, extras: MessageExtras = {}, fallbackSubject = "Wiadomość"): Promise<RenderedMessage> {
  const blocks: Block[] = [];
  const mark = (block: Block) => `\u0000${blocks.push(block) - 1}\u0000`;
  const hooks: RenderHooks = { filter: applyFilter, show: showValue, embed: (name, args, s) => embed(name, args, s, extras, mark) };
  const raw = tidy(await renderTemplate(parseTemplate(spec.body), scope, hooks));
  const subjectRaw = spec.subject ? await renderTemplate(parseTemplate(spec.subject), scope, hooks) : fallbackSubject;
  const asText = (s: string) => s.replace(MARK, (_, i) => blocks[Number(i)].text);
  const subject = asText(subjectRaw).replace(/\s+/g, " ").trim() || fallbackSubject;
  return { subject, body: asText(raw), html: mailLayout(inlineHtml(raw).replace(MARK, (_, i) => blocks[Number(i)].html), subject) };
}

/** Footer every customer mail carries: the manage link (also the erasure anchor) and the sender line. */
export function withCustomerFooter(message: RenderedMessage, manageUrl?: string): RenderedMessage {
  const lines = manageUrl ? ["", "", `Zarządzaj rezerwacją: ${manageUrl}`, "Zachowaj ten link dla siebie — daje dostęp do Twojej rezerwacji."] : [""];
  const footer = [...lines, "", "Sport po dzwonku · MOSiR Lublin"].join("\n");
  const html = appendToLayout(message.html, `<p style="color:#5b665f;font-size:13px;margin-top:24px">${inlineHtml(footer.trim())}</p>`);
  return { subject: message.subject, body: `${message.body}${footer}`, html };
}

// ---------------------------------------------------------------- scope

const host = (values: Record<string, unknown>): HostObject => ({ host: true, get: (name) => (name in values ? values[name] : null) });

/**
 * Names a reservation message can use when no rule scope is given (default messages sent by notify).
 * A rule's own scope takes precedence; names it doesn't know fall back here.
 */
export function reservationScope(contact: ReservationContact, ticket: Ticket | null, now: Date, base?: Scope): Scope {
  const first = contact.occurrences[0];
  const start = first ? new Date(first.start) : null;
  const windows = ticket?.windows ?? [];
  const names: Record<string, unknown> = {
    booking: host({ start, end: first ? new Date(first.end) : null, date: start, price: contact.amount, recurring: contact.recurring ?? false,
      cancel_reason: contact.cancelReason ?? null, starts_in: start ? start.getTime() - now.getTime() : null }),
    customer: host({ email: contact.email, name: null, group: null }),
    ticket: host({ code: ticket?.pin ?? null, valid_from: windows[0] ? new Date(windows[0].from) : null, valid_to: windows.at(-1) ? new Date(windows.at(-1)!.to) : null }),
    facility: host({ name: contact.facilityName, address: contact.address }),
    now, today: now,
  };
  return {
    lookup: (name) => {
      const own = base?.lookup(name);
      if (own !== undefined && own !== UNKNOWN) return own;
      return name in names ? names[name] : UNKNOWN;
    },
  };
}

/** Renders a default message (`ticket`, `reminder`, `cancelled`) from the facility plan, if the plan overrides it. */
export async function renderPlanOverride(model: DslModel | undefined, kind: MailKind, contact: ReservationContact, ticket: Ticket | null,
  manageUrl: string, now: Date, fallbackSubject: string): Promise<RenderedMessage | null> {
  if (!(DEFAULT_MESSAGES as string[]).includes(kind)) return null;
  const spec = model?.messages[kind];
  if (!spec) return null;
  const rendered = await renderDslMessage(spec, reservationScope(contact, ticket, now), {
    manageUrl, dates: contact.occurrences, facilityName: contact.facilityName, address: contact.address,
  }, fallbackSubject);
  return withCustomerFooter(rendered, manageUrl);
}

// ---------------------------------------------------------------- DSL methods

export type DslMailStep = { target: string; method: string; args: Record<string, string> };
export type DslMailEnv = {
  model: DslModel;
  facilityId: string;
  /** Booking in the rule context (`booking.*` triggers, customer actions); required for customer and ticket methods. */
  reservationId?: string | null;
  /** The rule's scope; reservation names (booking, customer, ticket, facility) are filled in when missing. */
  scope?: Scope;
  /** `<event>:<rule>:<step>`: the same on every retry of this step, so the provider sends once. */
  key: string;
  link?: MessageExtras["link"];
};

/** DSL methods whose effect is an e-mail. `dispatcher.alert` stays a panel alert (dispatch module). */
export const DSL_MAIL_METHODS = ["customer.notify", "admin.notify", "dispatcher.notify", "ticket.resend"] as const;
export const isDslMailStep = (step: { target: string; method: string }) =>
  (DSL_MAIL_METHODS as readonly string[]).includes(`${step.target}.${step.method}`);

/** `message: przypomnienie` or `message: "przypomnienie"`: the compiler keeps the source text. */
const messageName = (source: string) => source.trim().replace(/^(["'])(.*)\1$/, "$2");

async function manageUrlFor(ctx: Ctx, reservationId: string): Promise<string | undefined> {
  const token = await getManageTokenProvider()?.(ctx.tx, reservationId);
  return token ? `${getEnv().APP_URL.replace(/\/$/, "")}/r/${encodeURIComponent(token)}` : undefined;
}

async function notifyCustomer(ctx: Ctx, step: DslMailStep, env: DslMailEnv): Promise<void> {
  if (!env.reservationId) throw new Error("customer.notify: brak rezerwacji w kontekście reguły");
  const name = step.args.message !== undefined ? messageName(step.args.message) : undefined;
  // Built-in messages go through the regular job: ticket data, reminders and plan overrides in one place.
  if (name && !env.model.messages[name] && (DEFAULT_MESSAGES as string[]).includes(name)) {
    await enqueueMail(ctx, name as MailKind, env.reservationId, { key: env.key });
    return;
  }
  const contact = await reservationContact(ctx.tx, env.reservationId);
  if (!contact?.email) return; // Anonymised or no e-mail: nothing to send, by design.
  const spec: MessageSpec | undefined = name ? env.model.messages[name] : step.args.text !== undefined ? { body: step.args.text } : undefined;
  if (!spec) throw new Error(`customer.notify: nie ma wiadomości „${name ?? ""}” w planie`);
  const ticket = await reservationTicket(ctx.tx, env.reservationId);
  const manageUrl = await manageUrlFor(ctx, env.reservationId);
  const rendered = await renderDslMessage(spec, reservationScope(contact, ticket, ctx.now, env.scope), {
    link: env.link, manageUrl, dates: contact.occurrences, facilityName: contact.facilityName, address: contact.address,
  }, `Wiadomość: ${contact.facilityName}`);
  await getMailTransport().send(ctx.tx, {
    to: contact.email, ...withCustomerFooter(rendered, manageUrl), sentAt: ctx.now, idempotencyKey: `dsl:${env.key}`, category: "dsl_customer",
  });
}

async function notifyStaff(ctx: Ctx, step: DslMailStep, env: DslMailEnv, audience: "admin" | "dispatcher"): Promise<void> {
  const [place] = await ctx.tx.select({ name: facility.name, address: facility.address, schoolId: facility.schoolId }).from(facility).where(eq(facility.id, env.facilityId));
  if (!place) throw new Error(`${audience}.notify: nie ma obiektu ${env.facilityId}`);
  // admin = the school that owns the facility; dispatcher = MOSiR operators.
  const recipients = await ctx.tx.select({ id: staffUser.id, email: staffUser.email }).from(staffUser).where(audience === "admin"
    ? and(eq(staffUser.role, "school_admin"), eq(staffUser.schoolId, place.schoolId)) : eq(staffUser.role, "operator"));
  if (!recipients.length) { logger.warn("mail.dsl.no_recipients", { audience, facilityId: env.facilityId }); return; }
  const contact = env.reservationId ? await reservationContact(ctx.tx, env.reservationId) : null;
  const fallback: ReservationContact = { email: null, shortCode: "", facilityName: place.name, address: place.address, occurrences: [], amount: 0 };
  const scope = reservationScope(contact ?? fallback, null, ctx.now, env.scope);
  const appUrl = getEnv().APP_URL.replace(/\/$/, "");
  const panel = audience === "admin" ? `${appUrl}/panel` : `${appUrl}/dyspozytor`;
  const rendered = await renderDslMessage({ body: `${step.args.text ?? ""}\n\n${contact?.shortCode ? `Rezerwacja: ${contact.shortCode}\n` : ""}Panel: ${panel}` },
    scope, { facilityName: place.name, address: place.address }, `${place.name}: powiadomienie`);
  for (const person of recipients) {
    await getMailTransport().send(ctx.tx, {
      to: person.email, ...rendered, sentAt: ctx.now, idempotencyKey: `dsl:${env.key}:${person.id}`, category: `dsl_${audience}`,
    });
  }
}

/**
 * Executes a DSL `call` step that sends mail. Returns `false` when the step isn't a mail method,
 * so the interpreter can route it elsewhere (devices, bookings, webhooks).
 */
export async function runDslMailStep(ctx: Ctx, step: DslMailStep, env: DslMailEnv): Promise<boolean> {
  switch (`${step.target}.${step.method}`) {
    case "customer.notify": await notifyCustomer(ctx, step, env); return true;
    case "admin.notify": await notifyStaff(ctx, step, env, "admin"); return true;
    case "dispatcher.notify": await notifyStaff(ctx, step, env, "dispatcher"); return true;
    case "ticket.resend":
      if (!env.reservationId) throw new Error("ticket.resend: brak rezerwacji w kontekście reguły");
      await enqueueMail(ctx, "ticket", env.reservationId, { key: env.key });
      return true;
    default: return false;
  }
}
