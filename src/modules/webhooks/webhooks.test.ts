import { describe, expect, it, vi } from "vitest";
import { compileDsl, type Scope } from "@/src/modules/dsl";
import { isPrivateAddress, readFields, renderWebhookRequest, sendWebhook, WebhookError, type OutWebhookSpec, type SendDeps } from "./index";

function webhook(yaml: string): OutWebhookSpec {
  const result = compileDsl(`spaces:\n  hala: { slot: 60m }\nwebhooks:\n  hook:\n${yaml}`);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.model.webhooks.hook as OutWebhookSpec;
}
const host = (values: Record<string, unknown>) => ({ host: true as const, get: (name: string) => values[name] ?? null });
const scope: Scope = {
  lookup: (name) => ({
    facility: host({ name: "Hala SP 31", address: "ul. Szkolna 1, Lublin" }),
    booking: host({ start: new Date("2026-12-15T16:00:00Z"), end: new Date("2026-12-15T17:30:00Z"), price: 12550 }),
    customer: host({ name: "Jan \"Kowal\" Kowalski" }),
  } as Record<string, unknown>)[name] ?? Symbol.for("unknown"),
};

describe("rendering a webhook request", () => {
  it("fills url, headers and a JSON body; secrets come only from the resolved values", async () => {
    const spec = webhook(`    request: POST https://api.example.pl/obiekty/{{ facility.name | lower }}
    headers: { Authorization: "Bearer {{ secrets.token }}" }
    body:
      adres: "{{ facility.address }}"
      od: "{{ booking.end }}"
      dzien: "{{ booking.start | date }}"
      godzina: "{{ booking.start | time }}"
      kwota: "{{ booking.price | money }}"
      klient: "{{ customer.name }}"
      minut: 30
      lista: ["{{ facility.name }}", true]
`);
    const request = await renderWebhookRequest(spec, scope, { token: "sk_test_1" });
    expect(request).toEqual({
      method: "POST", url: "https://api.example.pl/obiekty/hala%20sp%2031",
      headers: { Authorization: "Bearer sk_test_1", "Content-Type": "application/json" },
      body: JSON.stringify({ adres: "ul. Szkolna 1, Lublin", od: "2026-12-15T17:30:00.000Z", dzien: "2026-12-15", godzina: "17:00",
        kwota: "125.50", klient: "Jan \"Kowal\" Kowalski", minut: 30, lista: ["Hala SP 31", true] }),
    });
    // Quotes in values cannot break out of the JSON.
    expect(JSON.parse(request.body!).klient).toBe("Jan \"Kowal\" Kowalski");
  });

  it("a curl body keeps its text; content type follows what it is", async () => {
    const json = webhook(`    curl: |\n      curl https://api.example.pl -d '{"a": "{{ facility.name | upper }}"}'\n`);
    expect(await renderWebhookRequest(json, scope, {})).toMatchObject({ body: '{"a": "HALA SP 31"}', headers: { "Content-Type": "application/json" } });
    const text = webhook(`    curl: |\n      curl https://api.example.pl -H 'content-type: text/csv' -d 'a;{{ booking.note | default("-") }}'\n`);
    expect(await renderWebhookRequest(text, { lookup: (n) => (n === "booking" ? host({}) : null) }, {})).toMatchObject({ body: "a;-", headers: { "content-type": "text/csv" } });
    const plain = webhook(`    curl: |\n      curl https://api.example.pl -d 'ok'\n`);
    expect((await renderWebhookRequest(plain, scope, {})).headers).toEqual({ "Content-Type": "text/plain; charset=utf-8" });
  });

  it("a GET has no body", async () => {
    expect(await renderWebhookRequest(webhook("    request: GET https://api.example.pl/x\n    body: { a: 1 }\n"), scope, {})).not.toHaveProperty("body");
  });

  it("stops on a missing secret, a broken address and a header with a line break", async () => {
    const spec = webhook(`    request: POST https://api.example.pl\n    headers: { X-Key: "{{ secrets.klucz }}" }\n`);
    await expect(renderWebhookRequest(spec, scope, {})).rejects.toMatchObject({ code: "missing_secret", message: expect.stringContaining("„klucz”") });
    await expect(renderWebhookRequest(spec, scope, { klucz: "a\r\nX-Evil: 1" })).rejects.toMatchObject({ code: "bad_request" });
    const url = webhook(`    request: POST https://{{ booking.note }}\n`);
    await expect(renderWebhookRequest(url, { lookup: () => host({}) }, {})).rejects.toMatchObject({ code: "bad_request" });
    const ftp = { ...url, url: "ftp://example.pl/x" };
    await expect(renderWebhookRequest(ftp, scope, {})).rejects.toMatchObject({ code: "bad_request" });
  });
});

describe("sending", () => {
  const spec = webhook(`    request: POST https://api.example.pl\n    response:\n      numer: { type: text, path: data.id }\n      ile: number\n      kiedy: datetime\n      dzien: date\n      gotowe: toggle\n`);
  const request = { method: "POST", url: "https://api.example.pl/", headers: { "X-A": "1" }, body: "{}" };
  const deps = (responses: (Response | Error)[]): SendDeps & { fetch: ReturnType<typeof vi.fn> } => {
    const queue = [...responses];
    return {
      fetch: vi.fn(async () => { const next = queue.shift()!; if (next instanceof Error) throw next; return next; }) as never,
      resolve: async () => ["93.184.216.34"], sleep: async () => {},
    };
  };
  const options = { timeoutMs: 1000, retry: 2, idempotencyKey: "rule:1:step:0" };

  it("reads typed response fields and sends the idempotency key", async () => {
    const d = deps([Response.json({ data: { id: 42 }, ile: "3", kiedy: "2026-12-15T17:00:00+01:00", dzien: "2026-12-15T00:00", gotowe: "true" }, { status: 201 })]);
    const result = await sendWebhook(request, spec, options, d);
    expect(result).toMatchObject({ status: 201, attempts: 1, fields: { numer: "42", ile: 3, kiedy: "2026-12-15T16:00:00.000Z", dzien: "2026-12-15", gotowe: true } });
    expect(d.fetch.mock.calls[0][1]).toMatchObject({ method: "POST", redirect: "manual", headers: { "X-A": "1", "Idempotency-Key": "rule:1:step:0" } });
  });

  it("retries 5xx, 429 and network errors with the same key, then succeeds", async () => {
    const d = deps([new Response("", { status: 503 }), new TypeError("fetch failed"), Response.json({})]);
    expect(await sendWebhook(request, spec, options, d)).toMatchObject({ status: 200, attempts: 3 });
    expect(new Set(d.fetch.mock.calls.map((call) => (call[1] as RequestInit & { headers: Record<string, string> }).headers["Idempotency-Key"]))).toEqual(new Set(["rule:1:step:0"]));
  });

  it("gives up after the retries, and does not retry a 4xx or a redirect", async () => {
    await expect(sendWebhook(request, spec, options, deps([new Response("", { status: 500 }), new Response("", { status: 502 }), new Response("", { status: 429 })])))
      .rejects.toMatchObject({ code: "http", status: 429 });
    const bad = deps([new Response("nope", { status: 401 })]);
    await expect(sendWebhook(request, spec, options, bad)).rejects.toMatchObject({ code: "http", status: 401 });
    expect(bad.fetch).toHaveBeenCalledTimes(1);
    await expect(sendWebhook(request, spec, options, deps([new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } })])))
      .rejects.toMatchObject({ code: "http", message: expect.stringContaining("przekierowaniem") });
  });

  it("aborts a request that takes longer than the timeout", async () => {
    const slow: SendDeps = {
      resolve: async () => ["93.184.216.34"], sleep: async () => {},
      fetch: ((_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))))) as never,
    };
    await expect(sendWebhook(request, spec, { ...options, timeoutMs: 20, retry: 0 }, slow)).rejects.toMatchObject({ code: "timeout" });
  });

  it("never connects to internal addresses", async () => {
    for (const [url, resolved] of [["https://localhost/x", []], ["https://db.internal/x", []], ["https://10.0.0.5/x", []], ["https://[::1]/x", []],
      ["https://evil.example.pl/x", ["93.184.216.34", "169.254.169.254"]]] as const) {
      const d = deps([Response.json({})]);
      d.resolve = async () => [...resolved];
      await expect(sendWebhook({ ...request, url }, spec, options, d)).rejects.toBeInstanceOf(WebhookError);
      expect(d.fetch).not.toHaveBeenCalled();
    }
    const unknown = deps([]);
    unknown.resolve = async () => { throw new Error("ENOTFOUND"); };
    await expect(sendWebhook(request, spec, options, unknown)).rejects.toMatchObject({ code: "network" });
  });

  it("classifies addresses", () => {
    expect(["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "nonsense"].filter((a) => !isPrivateAddress(a))).toEqual([]);
    expect(["93.184.216.34", "2606:2800:220:1::1", "::ffff:8.8.8.8"].filter(isPrivateAddress)).toEqual([]);
  });

  it("a response that is not JSON leaves every field empty", () => {
    expect(readFields("<html>", spec.response)).toEqual({ numer: null, ile: null, kiedy: null, dzien: null, gotowe: null });
    expect(readFields("{}", {})).toEqual({});
    expect(readFields('{"ile": "x", "kiedy": "wczoraj", "dzien": "jutro", "gotowe": 1, "numer": {"a": 1}}', spec.response))
      .toEqual({ numer: null, ile: null, kiedy: null, dzien: null, gotowe: null });
  });
});
