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
import { AvailabilityResponseSchema, PlanBlocksApplyResponseSchema, PlanBlocksResponseSchema, PlanResponseSchema, SettingsResponseSchema, type PlanBlockState } from "@/src/contracts/api";
import { GET as plan } from "@/app/api/v1/panel/facilities/[id]/plan/route";
import { POST as publish } from "@/app/api/v1/panel/facilities/[id]/plan/publish/route";
import { POST as blocks } from "@/app/api/v1/panel/facilities/[id]/plan/blocks/route";
import { POST as applyBlocks } from "@/app/api/v1/panel/facilities/[id]/plan/blocks/apply/route";
import { GET as settings } from "@/app/api/v1/panel/facilities/[id]/settings/route";
import { PUT as update } from "@/app/api/v1/panel/facilities/[id]/settings/[key]/route";
import { GET as availability } from "@/app/api/v1/facilities/[slug]/availability/route";
import { httpSetup, loginHttp, params, request, responseBody } from "./helpers";

const fixture = httpSetup();
const { db } = fixture;
const SLUG = "orlik-husarska";
const published = readFileSync(resolve(process.cwd(), `plans/demo/${SLUG}.yaml`), "utf8");

async function staff() {
  return { id: fixture.seed.facilities[SLUG], director: await loginHttp(fixture.seed.users.sp31), operator: await loginHttp(fixture.seed.users.operator) };
}
async function publishYaml(id: string, operator: string, yaml: string, expectedVersion: number) {
  return responseBody(await publish(request(`panel/facilities/${id}/plan/publish`, "POST", { yaml, expectedVersion }, { cookie: operator }), params({ id })));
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
  const { id, director, operator } = await staff();
  const yaml = published.replace("    slot: 60m\n", "    slot: 60m\n    closed_during: [liga]\n") + "\nextra_schedules:\n  liga: { label: Mecze ligi szkolnej }\n";
  expect(await publishYaml(id, operator, yaml, 1)).toMatchObject({ number: 2, changedSections: ["spaces", "extra_schedules"] });

  expect(await slotStates("2026-12-16")).toMatchObject({ "17:00": "free", "18:00": "free", "19:00": "free", "20:00": "free" });

  const liga = (await settingsOf(id, director)).grafik_liga;
  expect(liga).toMatchObject({ label: "Mecze ligi szkolnej", owner: "school", editable: true, value: [] });
  await putSetting(id, director, "grafik_liga", [{ from: "2026-12-16T18:00", to: "2026-12-16T20:00", note_public: "Mecz ligi" }], liga.version);

  // [18:00, 20:00) is taken like school time; the slots around it stay on sale.
  expect(await slotStates("2026-12-16")).toMatchObject({ "17:00": "free", "18:00": "school", "19:00": "school", "20:00": "free" });
});

test("republishing keeps what the director entered and adds settings and devices the new plan declares", async () => {
  const { id, director, operator } = await staff();
  const withLimit = `${published.trimEnd()}\nextra_fields:\n  limit: { type: number, default: 2, label: Rezerwacje dziennie }\n`;
  await publishYaml(id, operator, withLimit, 1);
  const limit = (await settingsOf(id, director)).pole_limit;
  expect(limit).toMatchObject({ value: 2, version: 1 });
  await putSetting(id, director, "pole_limit", 5, limit.version);

  const withTurnstile = `${withLimit.replace("devices: [brama, zaplecze]", "devices: [kolowrot, brama, zaplecze]")
    .replace("devices:\n", "devices:\n  kolowrot: { type: turnstile, driver: gunnebo, accepts: qr }\n")}  oplata: { type: money, default: 10zł, label: Opłata za światło }\n`;
  expect(await publishYaml(id, operator, withTurnstile, 2)).toMatchObject({ number: 3, changedSections: ["spaces", "devices", "extra_fields"] });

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

test("blocks: the plan opens as blocks, edits come back as plan text with problems on the blocks", async () => {
  const { id, director } = await staff();
  const draft = `${published}
rules:
  - name: Brama na koniec
    when: booking.ended
    do:
      - brama.lock
`;
  const open = async (yaml: string) => PlanBlocksResponseSchema.parse(await responseBody(await blocks(request(`panel/facilities/${id}/plan/blocks`, "POST", { yaml }, { cookie: director }), params({ id }))));
  const apply = async (yaml: string, workspace: unknown, status = 200) =>
    responseBody(await applyBlocks(request(`panel/facilities/${id}/plan/blocks/apply`, "POST", { yaml, workspace }, { cookie: director }), params({ id })), status);

  const plan = await open(draft);
  if (!plan.ok) throw new Error(plan.message);
  const [rule] = plan.workspace.blocks.blocks;
  const step = rule.inputs!.DO.block as PlanBlockState;
  expect(step).toMatchObject({ type: "c_brama", fields: { METHOD: "lock" } });

  // The director drags in a second lock and swaps the first for a method the lock does not have.
  step.next = { block: { type: "c_zaplecze", id: "nowy", fields: { METHOD: "lock" } } };
  step.fields!.METHOD = "blink";
  const broken = PlanBlocksApplyResponseSchema.parse(await apply(draft, plan.workspace));
  expect(broken.ok).toBe(false);
  expect(broken.yaml).toContain("      - brama.blink\n      - zaplecze.lock\n");
  expect(broken.issues).toEqual([{ blockId: step.id, message: expect.stringContaining("Brak metody „blink”"), severity: "error" }]);

  // Fixed, plus a bulk cancel without a space filter: allowed, but the block carries the warning.
  step.fields!.METHOD = "hold_open";
  step.next.block!.next = { block: { type: "s_bulk", id: "masowo", fields: { METHOD: "cancel" }, inputs: {
    FILTERS: { block: { type: "a_expr", fields: { NAME: "date" }, inputs: { VALUE: { block: { type: "e_ref", fields: { PATH: "today" } } } } } },
  } } };
  const fixed = PlanBlocksApplyResponseSchema.parse(await apply(broken.yaml, plan.workspace));
  expect(fixed).toMatchObject({ ok: true, errors: [], changedSections: ["rules"] });
  expect(fixed.issues).toEqual([{ blockId: "masowo", message: expect.stringContaining("bez filtra space"), severity: "warning" }]);
  expect(fixed.summary?.rules).toEqual([{ name: "Brama na koniec", when: "booking.ended" }]);

  // A plan the blocks cannot show says where to fix the text; writing into it is refused.
  const gap = await open(`${published}
rules:
  - name: X
    when: booking.ended
    if: limit >
    do: [brama.lock]
`);
  expect(gap).toMatchObject({ ok: false, line: published.split("\n").length + 4, message: expect.stringContaining("popraw w YAML") });
  expect(await apply("rules: [", plan.workspace, 422)).toMatchObject({ error: "plan_invalid" });
  expect((await blocks(request(`panel/facilities/${id}/plan/blocks`, "POST", { yaml: draft }), params({ id }))).status).toBe(401);
});
