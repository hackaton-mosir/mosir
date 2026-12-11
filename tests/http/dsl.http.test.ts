/**
 * DSL integration through the real HTTP handlers and Postgres: a published plan changes what
 * the CMS asks for (extra schedules and fields), what blocks bookings, and what devices exist.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { and, eq } from "drizzle-orm";
import { device, planVersion } from "@/src/db/schema";
import { newId } from "@/src/core/ids";
import { AvailabilityResponseSchema, PlanFlowResponseSchema, PlanResponseSchema, SettingsResponseSchema } from "@/src/contracts/api";
import { GET as plan } from "@/app/api/v1/panel/facilities/[id]/plan/route";
import { POST as publish } from "@/app/api/v1/panel/facilities/[id]/plan/publish/route";
import { POST as flow } from "@/app/api/v1/panel/facilities/[id]/plan/flow/route";
import { GET as settings } from "@/app/api/v1/panel/facilities/[id]/settings/route";
import { PUT as update } from "@/app/api/v1/panel/facilities/[id]/settings/[key]/route";
import { GET as availability } from "@/app/api/v1/facilities/[slug]/availability/route";
import { httpSetup, loginHttp, params, request, responseBody } from "./helpers";

const fixture = httpSetup();
const { db } = fixture;
const SLUG = "orlik-husarska";
const published = readFileSync(resolve(process.cwd(), `plans/demo/${SLUG}.yaml`), "utf8");

async function staff() {
  return { id: fixture.seed.facilities[SLUG], director: await loginHttp(fixture.seed.users.sp31) };
}
async function publishYaml(id: string, director: string, yaml: string, expectedVersion: number) {
  return responseBody(await publish(request(`panel/facilities/${id}/plan/publish`, "POST", { yaml, expectedVersion }, { cookie: director }), params({ id })));
}
async function settingsOf(id: string, cookie: string) {
  const body = SettingsResponseSchema.parse(await responseBody(await settings(request(`panel/facilities/${id}/settings`, "GET", undefined, { cookie }), params({ id }))));
  return Object.fromEntries(body.items.map((item) => [item.key, item]));
}
async function putSetting(id: string, cookie: string, key: string, value: unknown, expectedVersion: number) {
  return responseBody(await update(request(`panel/facilities/${id}/settings/${key}`, "PUT", { value, expectedVersion }, { cookie }), params({ id, key })));
}
/** Slot state by local start hour, e.g. { "18:00": "free" }. */
async function slotStates(date: string) {
  const body = AvailabilityResponseSchema.parse(await responseBody(await availability(request(`facilities/${SLUG}/availability?from=${date}&days=1`), params({ slug: SLUG }))));
  const local = (iso: string) => new Intl.DateTimeFormat("pl-PL", { timeZone: "Europe/Warsaw", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  return Object.fromEntries(body.days[0].slots.map((slot) => [local(slot.start), slot.state]));
}

test("a schedule the plan closes during blocks bookings as soon as the director fills it in", async () => {
  const { id, director } = await staff();
  const yaml = published.replace("    slot: 60m\n", "    slot: 60m\n    closed_during: [liga]\n") + "\nextra_schedules:\n  liga: { label: Mecze ligi szkolnej }\n";
  expect(await publishYaml(id, director, yaml, 1)).toMatchObject({ number: 2, changedSections: ["spaces", "extra_schedules"] });

  expect(await slotStates("2026-12-16")).toMatchObject({ "17:00": "free", "18:00": "free", "19:00": "free", "20:00": "free" });

  const liga = (await settingsOf(id, director)).grafik_liga;
  expect(liga).toMatchObject({ label: "Mecze ligi szkolnej", owner: "school", editable: true, value: [] });
  await putSetting(id, director, "grafik_liga", [{ from: "2026-12-16T18:00", to: "2026-12-16T20:00", note_public: "Mecz ligi" }], liga.version);

  // [18:00, 20:00) is taken like school time; the slots around it stay on sale.
  expect(await slotStates("2026-12-16")).toMatchObject({ "17:00": "free", "18:00": "school", "19:00": "school", "20:00": "free" });
});

test("republishing keeps what the director entered and adds settings and devices the new plan declares", async () => {
  const { id, director } = await staff();
  const withLimit = `${published.trimEnd()}\nextra_fields:\n  limit: { type: number, default: 2, label: Rezerwacje dziennie }\n`;
  await publishYaml(id, director, withLimit, 1);
  const limit = (await settingsOf(id, director)).pole_limit;
  expect(limit).toMatchObject({ value: 2, version: 1 });
  await putSetting(id, director, "pole_limit", 5, limit.version);

  const withTurnstile = `${withLimit.replace("devices: [brama, zaplecze]", "devices: [kolowrot, brama, zaplecze]")
    .replace("devices:\n", "devices:\n  kolowrot: { type: turnstile, driver: gunnebo, accepts: qr }\n")}  oplata: { type: money, default: 10zł, label: Opłata za światło }\n`;
  expect(await publishYaml(id, director, withTurnstile, 2)).toMatchObject({ number: 3, changedSections: ["spaces", "devices", "extra_fields"] });

  const after = await settingsOf(id, director);
  expect(after.pole_limit).toMatchObject({ value: 5, version: 2 });
  expect(after.pole_oplata).toMatchObject({ value: 10, version: 1, help: expect.stringContaining("w złotych") });

  const [turnstile] = await db.select().from(device).where(and(eq(device.facilityId, id), eq(device.name, "kolowrot")));
  expect(turnstile).toMatchObject({ driver: "sim", config: { kind: "lock" }, batteryPct: null });
  const [gate] = await db.select().from(device).where(and(eq(device.facilityId, id), eq(device.name, "brama")));
  expect(gate.config).toHaveProperty("bring");

  const view = PlanResponseSchema.parse(await responseBody(await plan(request(`panel/facilities/${id}/plan`, "GET", undefined, { cookie: director }), params({ id }))));
  expect(view.summary.paths[0]).toMatchObject({ points: [{ name: "kolowrot" }, { name: "brama" }, { name: "zaplecze" }], label: [expect.stringContaining("kod QR"), expect.stringContaining("PIN"), expect.stringContaining("PIN")] });
});

test("an unpublished draft is listed in the history but never becomes the plan in force", async () => {
  const { id, director } = await staff();
  await db.insert(planVersion).values({ id: newId(), facilityId: id, number: 2, yaml: "spaces: {}", compiled: {}, status: "draft" });
  const view = PlanResponseSchema.parse(await responseBody(await plan(request(`panel/facilities/${id}/plan`, "GET", undefined, { cookie: director }), params({ id }))));
  expect(view.versions.map((v) => [v.number, v.status, v.publishedAt === null])).toEqual([[2, "draft", true], [1, "published", false]]);
  expect(view.current).toMatchObject({ number: 1, status: "published", yaml: published });
});

test("flow: the plan opens as a workflow, an edit comes back as plan text with only that step changed", async () => {
  const { id, director } = await staff();
  const draft = `${published}
rules:
  - name: Brama na koniec
    when: booking.ended
    do:
      - brama.lock
`;
  const call = async (body: unknown, status = 200) =>
    responseBody(await flow(request(`panel/facilities/${id}/plan/flow`, "POST", body, { cookie: director }), params({ id })), status);

  const opened = PlanFlowResponseSchema.parse(await call({ yaml: draft }));
  if (!opened.ok) throw new Error(opened.message);
  const rule = opened.flows.find((f) => f.name === "Brama na koniec")!;
  expect(rule.summary).toBe("Koniec rezerwacji");
  expect(rule.nodes.map((n) => n.code)).toEqual(["when", "brama.lock"]);
  const path = rule.path;

  // The director adds a step from the palette at the end of the rule: the rest of the text stays byte for byte.
  const added = PlanFlowResponseSchema.parse(await call({ yaml: draft, edit: { op: "insert", list: [...path, "do"], index: 1, code: "dispatcher.notify" } }));
  expect(added.yaml).toBe(draft.replace("      - brama.lock\n", "      - brama.lock\n      - dispatcher.notify: { text: \"\" }\n"));
  if (!added.ok) throw new Error(added.message);
  expect(added.flows.find((f) => f.name === "Brama na koniec")!.nodes.map((n) => n.title)).toContain("Dyspozytor: powiadom");

  // Broken text cannot be edited from the flow view; reading it points at the line to fix.
  expect(await call({ yaml: "rules: [", edit: { op: "remove", path: ["rules", 0] } }, 422)).toMatchObject({ error: "plan_invalid" });
  expect(PlanFlowResponseSchema.parse(await call({ yaml: "rules: [" }))).toMatchObject({ ok: false, line: 1 });
  expect((await flow(request(`panel/facilities/${id}/plan/flow`, "POST", { yaml: draft }), params({ id }))).status).toBe(401);
});
