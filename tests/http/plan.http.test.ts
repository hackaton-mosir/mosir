import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { accessGrant, eventLog } from "@/src/db/schema";
import { AvailabilityResponseSchema, PlanCheckResponseSchema, PlanPublishResponseSchema, PlanResponseSchema } from "@/src/contracts/api";
import { GET as plan } from "@/app/api/v1/panel/facilities/[id]/plan/route";
import { POST as validate } from "@/app/api/v1/panel/facilities/[id]/plan/validate/route";
import { POST as publish } from "@/app/api/v1/panel/facilities/[id]/plan/publish/route";
import { GET as handbook } from "@/app/api/v1/panel/plan-docs/[kind]/route";
import { GET as availability } from "@/app/api/v1/facilities/[slug]/availability/route";
import { httpSetup, loginHttp, params, payHttp, request, reserveHttp, responseBody } from "./helpers";

const fixture = httpSetup();
const { db } = fixture;
const yaml = readFileSync(resolve(process.cwd(), "plans/demo/orlik-husarska.yaml"), "utf8");
const longerSlots = `${yaml.trimEnd()}\nbooking:\n  slot: 90m\n`;

test("plan editor: director reads and checks, operator publishes a new version the portal uses at once", async () => {
  const id = fixture.seed.facilities["orlik-husarska"];
  const director = await loginHttp(fixture.seed.users.sp31);
  const operator = await loginHttp(fixture.seed.users.operator);
  const path = `panel/facilities/${id}/plan`;

  const forDirector = PlanResponseSchema.parse(await responseBody(await plan(request(path, "GET", undefined, { cookie: director }), params({ id }))));
  expect(forDirector).toMatchObject({ canPublish: false, current: { number: 1, status: "published" }, template: { name: "orlik-samoobslugowy" } });
  expect(forDirector.current.yaml).toBe(yaml);
  expect(forDirector.dictionary.map((section) => section.name)).toContain("paths");
  const otherSchool = fixture.seed.facilities["sala-rury"];
  expect(await responseBody(await plan(request(`panel/facilities/${otherSchool}/plan`, "GET", undefined, { cookie: director }), params({ id: otherSchool })), 403)).toMatchObject({ error: "forbidden" });

  const broken = PlanCheckResponseSchema.parse(await responseBody(await validate(request(`${path}/validate`, "POST", { yaml: `${yaml}lighting: {}\n` }, { cookie: director }), params({ id }))));
  expect(broken).toMatchObject({ ok: false, summary: null, errors: [{ code: "unknown_section", line: yaml.split("\n").length }] });
  const checked = PlanCheckResponseSchema.parse(await responseBody(await validate(request(`${path}/validate`, "POST", { yaml: longerSlots }, { cookie: director }), params({ id }))));
  expect(checked).toMatchObject({ ok: true, changedSections: ["booking"], summary: { booking: { slotMinutes: 90 } } });

  expect(await responseBody(await publish(request(`${path}/publish`, "POST", { yaml: longerSlots, expectedVersion: 1 }, { cookie: director }), params({ id })), 403)).toMatchObject({ error: "forbidden" });
  const invalid = await responseBody(await publish(request(`${path}/publish`, "POST", { yaml: `${yaml}lighting: {}\n`, expectedVersion: 1 }, { cookie: operator }), params({ id })), 422);
  expect(invalid).toMatchObject({ error: "plan_invalid", details: { errors: [{ code: "unknown_section" }] } });

  const published = PlanPublishResponseSchema.parse(await responseBody(await publish(request(`${path}/publish`, "POST", { yaml: longerSlots, expectedVersion: 1 }, { cookie: operator }), params({ id }))));
  expect(published).toMatchObject({ number: 2, changedSections: ["booking"] });
  expect(await responseBody(await publish(request(`${path}/publish`, "POST", { yaml: longerSlots, expectedVersion: 1 }, { cookie: operator }), params({ id })), 409)).toMatchObject({ error: "plan_version_conflict" });

  const after = PlanResponseSchema.parse(await responseBody(await plan(request(path, "GET", undefined, { cookie: operator }), params({ id }))));
  expect(after.versions.map((version) => [version.number, version.status])).toEqual([[2, "published"], [1, "archived"]]);
  const slots = AvailabilityResponseSchema.parse(await responseBody(await availability(request("facilities/orlik-husarska/availability?from=2026-12-16&days=1"), params({ slug: "orlik-husarska" }))));
  expect(slots.days[0].slots.every((slot) => Date.parse(slot.end) - Date.parse(slot.start) === 90 * 60_000)).toBe(true);
  expect((await db.select().from(eventLog).where(eq(eventLog.type, "plan.published"))).map((row) => row.facilityId)).toEqual([id]);
});

test("with future access codes a booking change publishes, a path change is refused", async () => {
  const held = await reserveHttp();
  await payHttp(db, held.paymentUrl);
  expect((await db.select().from(accessGrant)).map((grant) => grant.status)).not.toContain("revoked");
  const id = fixture.seed.facilities["orlik-husarska"];
  const operator = await loginHttp(fixture.seed.users.operator);
  const path = `panel/facilities/${id}/plan/publish`;
  // Regression: compiled plans come back from jsonb with reordered keys and used to look "changed".
  expect(await responseBody(await publish(request(path, "POST", { yaml: longerSlots, expectedVersion: 1 }, { cookie: operator }), params({ id })))).toMatchObject({ number: 2, changedSections: ["booking"] });
  const newPath = `${longerSlots}paths:\n  default:\n    points: [brama]\n    label: [Wpisz PIN na bramie.]\n`;
  expect(await responseBody(await publish(request(path, "POST", { yaml: newPath, expectedVersion: 2 }, { cookie: operator }), params({ id })), 422)).toMatchObject({ error: "paths_in_use" });
});

test("plan DSL docs and agent skill download as Markdown for staff only", async () => {
  expect(await responseBody(await handbook(request("panel/plan-docs/skill"), params({ kind: "skill" })), 401)).toMatchObject({ error: "unauthorized" });
  const cookie = await loginHttp(fixture.seed.users.sp31);
  for (const [kind, filename, start] of [["skill", "SKILL.md", "---\nname: mosir-plan-dsl"], ["docs", "dsl-planu-dokumentacja.md", "# DSL planu obiektu"]] as const) {
    const response = await handbook(request(`panel/plan-docs/${kind}`, "GET", undefined, { cookie }), params({ kind }));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe(`attachment; filename="${filename}"`);
    const text = await response.text();
    expect(text.startsWith(start)).toBe(true);
    expect(text).toContain("## Dodatek B: szablony");
  }
  expect(await responseBody(await handbook(request("panel/plan-docs/secrets", "GET", undefined, { cookie }), params({ kind: "secrets" })), 404)).toMatchObject({ error: "not_found" });
});
