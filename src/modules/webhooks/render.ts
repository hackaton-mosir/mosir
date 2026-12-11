/**
 * Outgoing webhook request from a compiled plan: url, headers and body templates rendered with the
 * caller's scope (booking, customer, …) and `secrets.*`. Values are machine-friendly: ISO times, plain numbers.
 */
import { isHost, parseTemplate, renderTemplate, UNKNOWN, type HostObject, type RenderHooks, type Scope, type WebhookSpec } from "@/src/modules/dsl";

export type OutWebhookSpec = Extract<WebhookSpec, { dir: "out" }>;
export type WebhookRequest = { method: string; url: string; headers: Record<string, string>; body?: string };

export class WebhookError extends Error {
  constructor(readonly code: "missing_secret" | "bad_request" | "blocked" | "timeout" | "network" | "http", message: string, readonly status?: number) {
    super(message);
  }
}

const ZONE = "Europe/Warsaw";
const blank = (v: unknown) => v === null || v === undefined || v === UNKNOWN || v === "";
function asDate(v: unknown): Date | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v))) return new Date(v);
  return null;
}
const local = (d: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("sv-SE", { timeZone: ZONE, ...options }).format(d);

export function showWebhookValue(v: unknown): string {
  if (blank(v) || isHost(v) || typeof v === "symbol") return "";
  const date = asDate(v);
  if (date) return date.toISOString();
  if (Array.isArray(v)) return v.map(showWebhookValue).join(",");
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function filter(name: string, value: unknown, args: unknown[]): unknown {
  const date = asDate(value);
  switch (name) {
    case "date": return date ? local(date, { year: "numeric", month: "2-digit", day: "2-digit" }) : value;
    case "time": return date ? local(date, { hour: "2-digit", minute: "2-digit" }) : value;
    /** Amounts in the engine are grosze; an API gets złote with two decimals. */
    case "money": return typeof value === "number" && Number.isFinite(value) ? (value / 100).toFixed(2) : value;
    case "upper": return showWebhookValue(value).toUpperCase();
    case "lower": return showWebhookValue(value).toLowerCase();
    case "default": return blank(value) ? args[0] ?? "" : value;
    default: return value;
  }
}

/** `secrets.<name>` reads from the resolved values; a name without one stops the request before it is built. */
function withSecrets(scope: Scope, secrets: Record<string, string>): Scope {
  const host: HostObject = {
    host: true,
    get: (name) => {
      if (!(name in secrets)) throw new WebhookError("missing_secret", `Brakuje sekretu „${name}” w CMS-ie.`);
      return secrets[name];
    },
  };
  return { lookup: (name) => (name === "secrets" ? host : scope.lookup(name)) };
}

const hooks: RenderHooks = { filter, show: showWebhookValue, embed: () => "" };
const render = (text: string, scope: Scope) => (text.includes("{{") || text.includes("{%") ? renderTemplate(parseTemplate(text), scope, hooks) : Promise.resolve(text));

async function renderBody(value: unknown, scope: Scope): Promise<unknown> {
  if (typeof value === "string") return render(value, scope);
  if (Array.isArray(value)) return Promise.all(value.map((item) => renderBody(item, scope)));
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(await Promise.all(Object.entries(value).map(async ([k, v]) => [k, await renderBody(v, scope)])));
  }
  return value;
}

const hasHeader = (headers: Record<string, string>, name: string) => Object.keys(headers).some((key) => key.toLowerCase() === name.toLowerCase());

export async function renderWebhookRequest(spec: OutWebhookSpec, scope: Scope, secrets: Record<string, string>): Promise<WebhookRequest> {
  const full = withSecrets(scope, secrets);
  const url = await render(spec.url, full);
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new WebhookError("bad_request", "Adres webhooka po wstawieniu wartości nie jest poprawnym adresem."); }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new WebhookError("bad_request", "Adres webhooka musi zaczynać się od https://.");
  const headers: Record<string, string> = {};
  for (const [name, template] of Object.entries(spec.headers)) {
    const value = await render(template, full);
    // A value with a line break would smuggle a second header into the request.
    if (/[\r\n]/.test(value)) throw new WebhookError("bad_request", `Nagłówek „${name}” po wstawieniu wartości zawiera znak nowej linii.`);
    headers[name] = value;
  }
  let body: string | undefined;
  if (spec.body !== undefined && spec.body !== null && spec.method !== "GET") {
    if (typeof spec.body === "string") {
      body = await render(spec.body, full);
      if (!hasHeader(headers, "content-type")) headers["Content-Type"] = isJson(body) ? "application/json" : "text/plain; charset=utf-8";
    } else {
      body = JSON.stringify(await renderBody(spec.body, full));
      if (!hasHeader(headers, "content-type")) headers["Content-Type"] = "application/json";
    }
  }
  return { method: spec.method, url: parsed.toString(), headers, ...(body === undefined ? {} : { body }) };
}

function isJson(text: string): boolean {
  try { JSON.parse(text); return true; } catch { return false; }
}
