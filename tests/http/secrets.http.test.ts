import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { eventLog, facilitySecret } from "@/src/db/schema";
import { PlanCheckResponseSchema, PlanResponseSchema, PutSecretResponseSchema, SecretsResponseSchema, WebhookTestResponseSchema } from "@/src/contracts/api";
import { GET as plan } from "@/app/api/v1/panel/facilities/[id]/plan/route";
import { POST as validate } from "@/app/api/v1/panel/facilities/[id]/plan/validate/route";
import { POST as publish } from "@/app/api/v1/panel/facilities/[id]/plan/publish/route";
import { GET as list } from "@/app/api/v1/panel/facilities/[id]/secrets/route";
import { DELETE as remove, PUT as put } from "@/app/api/v1/panel/facilities/[id]/secrets/[name]/route";
import { POST as testSend } from "@/app/api/v1/panel/facilities/[id]/webhooks/[name]/test/route";
import { httpSetup, loginHttp, params, request, responseBody } from "./helpers";

const fixture = httpSetup();
const { db } = fixture;
const base = readFileSync(resolve(process.cwd(), "plans/demo/orlik-husarska.yaml"), "utf8");
// A literal public IP: the address guard needs no DNS lookup in tests.
const yaml = `${base}
webhooks:
  sprzatanie:
    request: POST https://93.184.216.34/zlecenia
    headers:
      Authorization: "Bearer {{ secrets.czystosc_token }}"
    body:
      obiekt: "{{ facility.name }}"
      od: "{{ booking.end }}"
    response:
      numer: { type: text, path: data.id }
`;
const VALUE = "sk_live_0123456789abcdef";
afterEach(() => { vi.unstubAllGlobals(); });

test("a director stores a secret, the plan check sees it, and its value never comes back", async () => {
  const id = fixture.seed.facilities["orlik-husarska"];
  const director = await loginHttp(fixture.seed.users.sp31);
  const path = `panel/facilities/${id}`;
  const check = async () => PlanCheckResponseSchema.parse(await responseBody(await validate(request(`${path}/plan/validate`, "POST", { yaml }, { cookie: director }), params({ id }))));

  const before = await check();
  expect(before.ok).toBe(true);
  expect(before.warnings.map((w) => w.message)).toEqual([expect.stringMatching(/Sekret „czystosc_token” nie jest ustawiony/)]);
  expect(before.summary?.webhooks).toEqual([{ name: "sprzatanie", dir: "out", secrets: ["czystosc_token"] }]);

  const saved = PutSecretResponseSchema.parse(await responseBody(await put(request(`${path}/secrets/czystosc_token`, "PUT", { value: `  ${VALUE}\n` }, { cookie: director }), params({ id, name: "czystosc_token" }))));
  expect(saved).toMatchObject({ name: "czystosc_token", hint: "cdef" });
  const listed = SecretsResponseSchema.parse(await responseBody(await list(request(`${path}/secrets`, "GET", undefined, { cookie: director }), params({ id }))));
  expect(listed).toMatchObject({ canEdit: true, items: [{ name: "czystosc_token", hint: "cdef", readable: true, updatedBy: expect.any(String) }] });
  expect(JSON.stringify(listed)).not.toContain(VALUE);
  const [row] = await db.select().from(facilitySecret);
  expect(row.ciphertext).not.toContain("0123456789");
  expect((await check()).warnings).toEqual([]);

  // Replacing keeps one row; the audit log names the secret but never holds its value.
  await responseBody(await put(request(`${path}/secrets/czystosc_token`, "PUT", { value: "drugi-klucz-123" }, { cookie: director }), params({ id, name: "czystosc_token" })));
  expect(await db.select().from(facilitySecret)).toHaveLength(1);
  const events = await db.select().from(eventLog).where(eq(eventLog.type, "secret.changed"));
  expect(events.map((e) => e.payload)).toEqual([{ name: "czystosc_token", change: "added" }, { name: "czystosc_token", change: "replaced" }]);
  expect(JSON.stringify(events)).not.toMatch(/sk_live|drugi-klucz/);

  // Publishing is allowed with or without the value: a missing secret is a warning.
  expect(await responseBody(await publish(request(`${path}/plan/publish`, "POST", { yaml, expectedVersion: 1 }, { cookie: director }), params({ id })))).toMatchObject({ number: 2 });
  const view = PlanResponseSchema.parse(await responseBody(await plan(request(`${path}/plan`, "GET", undefined, { cookie: director }), params({ id }))));
  expect(view.summary.webhooks).toEqual([{ name: "sprzatanie", dir: "out", secrets: ["czystosc_token"] }]);

  await responseBody(await remove(request(`${path}/secrets/czystosc_token`, "DELETE", undefined, { cookie: director }), params({ id, name: "czystosc_token" })));
  expect(await db.select().from(facilitySecret)).toEqual([]);
  expect(await responseBody(await remove(request(`${path}/secrets/czystosc_token`, "DELETE", undefined, { cookie: director }), params({ id, name: "czystosc_token" })), 404)).toMatchObject({ error: "not_found" });
});

test("bad names and values are refused; the operator sees names but cannot write", async () => {
  const id = fixture.seed.facilities["orlik-husarska"];
  const director = await loginHttp(fixture.seed.users.sp31);
  const operator = await loginHttp(fixture.seed.users.operator);
  const path = `panel/facilities/${id}/secrets`;
  for (const [name, value] of [["Token", "x"], ["a".repeat(65), "x"], ["token", "dwie\nlinie"], ["token", "   "]] as const) {
    expect(await responseBody(await put(request(`${path}/${name}`, "PUT", { value }, { cookie: director }), params({ id, name })), 400)).toMatchObject({ error: "validation_failed" });
  }
  expect(await responseBody(await remove(request(`${path}/Token`, "DELETE", undefined, { cookie: director }), params({ id, name: "Token" })), 400)).toMatchObject({ error: "validation_failed" });
  await responseBody(await put(request(`${path}/krotki`, "PUT", { value: "abc" }, { cookie: director }), params({ id, name: "krotki" })));

  expect(await responseBody(await put(request(`${path}/token`, "PUT", { value: "x" }, { cookie: operator }), params({ id, name: "token" })), 403)).toMatchObject({ error: "forbidden" });
  expect(await responseBody(await remove(request(`${path}/krotki`, "DELETE", undefined, { cookie: operator }), params({ id, name: "krotki" })), 403)).toMatchObject({ error: "forbidden" });
  const seen = SecretsResponseSchema.parse(await responseBody(await list(request(path, "GET", undefined, { cookie: operator }), params({ id }))));
  // A short value shows no hint at all.
  expect(seen).toMatchObject({ canEdit: false, items: [{ name: "krotki", hint: null }] });
});

test("a test send renders the draft with real secrets, masks them in the answer and reads the response", async () => {
  const id = fixture.seed.facilities["orlik-husarska"];
  const director = await loginHttp(fixture.seed.users.sp31);
  const send = (body: unknown, name = "sprzatanie") => testSend(request(`panel/facilities/${id}/webhooks/${name}/test`, "POST", body, { cookie: director }), params({ id, name }));

  const missing = WebhookTestResponseSchema.parse(await responseBody(await send({ yaml })));
  expect(missing).toMatchObject({ ok: false, request: null, error: { code: "missing_secret", message: expect.stringContaining("czystosc_token") } });

  await responseBody(await put(request(`panel/facilities/${id}/secrets/czystosc_token`, "PUT", { value: VALUE }, { cookie: director }), params({ id, name: "czystosc_token" })));
  const remote = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ data: { id: 77 }, echo: VALUE }, { status: 201 }));
  vi.stubGlobal("fetch", remote);
  const sent = WebhookTestResponseSchema.parse(await responseBody(await send({ yaml })));
  expect(remote).toHaveBeenCalledTimes(1);
  const [url, init] = remote.mock.calls[0];
  expect(url).toBe("https://93.184.216.34/zlecenia");
  expect(init.headers).toMatchObject({ Authorization: `Bearer ${VALUE}`, "Content-Type": "application/json", "Idempotency-Key": expect.stringMatching(/^test:/) });
  expect(JSON.parse(String(init.body))).toMatchObject({ obiekt: expect.any(String), od: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/) });
  expect(sent).toMatchObject({ ok: true, error: null, request: { headers: { Authorization: "Bearer [sekret]" } }, response: { status: 201, fields: { numer: "77" } } });
  expect(JSON.stringify(sent)).not.toContain(VALUE);

  const failing = vi.fn(async () => new Response(`denied ${VALUE}`, { status: 401 }));
  vi.stubGlobal("fetch", failing);
  const denied = WebhookTestResponseSchema.parse(await responseBody(await send({ yaml })));
  expect(denied).toMatchObject({ ok: false, error: { code: "http", status: 401 }, request: { headers: { Authorization: "Bearer [sekret]" } } });

  const internal = yaml.replace("https://93.184.216.34/zlecenia", "https://127.0.0.1/zlecenia");
  expect(WebhookTestResponseSchema.parse(await responseBody(await send({ yaml: internal })))).toMatchObject({ ok: false, error: { code: "blocked" } });
  expect(failing).toHaveBeenCalledTimes(1);

  const broken = yaml.replace("https://93.184.216.34/zlecenia", "https://{{ booking.note }}");
  expect(WebhookTestResponseSchema.parse(await responseBody(await send({ yaml: broken })))).toMatchObject({ ok: false, request: null, error: { code: "bad_request" } });

  expect(await responseBody(await send({ yaml: `${yaml}lighting: {}\n` }), 422)).toMatchObject({ error: "plan_invalid" });
  expect(await responseBody(await send({ yaml }, "nieznany"), 404)).toMatchObject({ error: "not_found" });
  const operator = await loginHttp(fixture.seed.users.operator);
  expect(await responseBody(await testSend(request(`panel/facilities/${id}/webhooks/sprzatanie/test`, "POST", { yaml }, { cookie: operator }), params({ id, name: "sprzatanie" })), 403)).toMatchObject({ error: "forbidden" });
});
