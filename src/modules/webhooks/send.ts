/**
 * Sends a rendered webhook request: refuses internal addresses, enforces the plan's timeout, retries
 * network errors, 429 and 5xx with the same `Idempotency-Key`, and reads the declared response fields.
 */
import { assertPublicDestination, type Resolve } from "./guard";
import { WebhookError, type OutWebhookSpec, type WebhookRequest } from "./render";

export type SendDeps = {
  fetch: typeof fetch;
  resolve: Resolve;
  /** Waits between attempts; tests pass a no-op. */
  sleep?: (ms: number) => Promise<void>;
};
export type SendOptions = { timeoutMs: number; retry: number; idempotencyKey: string };
export type WebhookResponse = {
  status: number; attempts: number; durationMs: number;
  /** Declared `response` fields, typed; a missing or unreadable field is null. */
  fields: Record<string, unknown>;
  /** First 2 kB of the response body, for the panel. */
  excerpt: string;
};

const EXCERPT = 2048;
const retryable = (status: number) => status === 429 || status >= 500;

export async function sendWebhook(request: WebhookRequest, spec: Pick<OutWebhookSpec, "response">, options: SendOptions, deps: SendDeps): Promise<WebhookResponse> {
  await assertPublicDestination(request.url, deps.resolve);
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  // Duration only: a monotonic timer, not the business clock.
  const started = performance.now();
  let lastError: WebhookError | undefined;
  for (let attempt = 1; attempt <= options.retry + 1; attempt++) {
    if (attempt > 1) await sleep(500 * 2 ** (attempt - 2));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);
    try {
      const response = await deps.fetch(request.url, {
        method: request.method, body: request.body, signal: controller.signal,
        headers: { "User-Agent": "SportPoDzwonku-Webhook/1", ...request.headers, "Idempotency-Key": options.idempotencyKey },
        // A redirect could lead to an internal address the guard never saw.
        redirect: "manual",
      });
      const text = await response.text();
      if (response.status >= 300 && response.status < 400) throw new WebhookError("http", `Serwer odpowiedział przekierowaniem (${response.status}); podaj docelowy adres.`, response.status);
      if (!response.ok) {
        lastError = new WebhookError("http", `Serwer odpowiedział błędem ${response.status}.`, response.status);
        if (retryable(response.status)) continue;
        throw lastError;
      }
      return { status: response.status, attempts: attempt, durationMs: performance.now() - started, fields: readFields(text, spec.response), excerpt: text.slice(0, EXCERPT) };
    } catch (error) {
      if (error instanceof WebhookError) throw error;
      lastError = controller.signal.aborted
        ? new WebhookError("timeout", `Serwer nie odpowiedział w ${Math.round(options.timeoutMs / 1000)} s.`)
        : new WebhookError("network", `Nie udało się połączyć: ${(error as Error).message}.`);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError!;
}

function at(data: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((value, key) => (value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined), data);
}

/** `response: { numer: text, termin: { type: datetime, path: data.when } }` → typed values. */
export function readFields(text: string, response: OutWebhookSpec["response"]): Record<string, unknown> {
  const names = Object.keys(response);
  if (!names.length) return {};
  let data: unknown;
  try { data = JSON.parse(text); } catch { return Object.fromEntries(names.map((name) => [name, null])); }
  return Object.fromEntries(names.map((name) => [name, coerce(at(data, response[name].path ?? name), response[name].type)]));
}

function coerce(value: unknown, type: string): unknown {
  if (value === undefined || value === null || value === "") return null;
  switch (type) {
    case "number": case "money": { const n = typeof value === "number" ? value : Number(value); return Number.isFinite(n) ? n : null; }
    case "toggle": return typeof value === "boolean" ? value : value === "true" ? true : value === "false" ? false : null;
    case "datetime": { const t = Date.parse(String(value)); return Number.isNaN(t) ? null : new Date(t).toISOString(); }
    case "date": return /^\d{4}-\d{2}-\d{2}/.test(String(value)) ? String(value).slice(0, 10) : null;
    default: return typeof value === "object" ? JSON.stringify(value) : String(value);
  }
}
