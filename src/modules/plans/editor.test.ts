import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadDemoPlans } from "./demo";
import { cardOf, changedSections, checkPlanDraft, planDictionary, summarizePlan } from "./editor";

const current = loadDemoPlans()["orlik-husarska"];
const yaml = readFileSync(resolve(process.cwd(), "plans/demo/orlik-husarska.yaml"), "utf8");
const lineOf = (source: string, text: string) => source.split("\n").findIndex((line) => line.includes(text)) + 1;

describe("plan editor", () => {
  it("accepts the published plan unchanged and reports no changed sections", () => {
    expect(checkPlanDraft(yaml, { current })).toMatchObject({ ok: true, errors: [], changedSections: [] });
  });

  it("lists the parts of the plan whose meaning changed", () => {
    const draft = yaml.replace("slot: 60m", "slot: 90m").replace("residents: {}", "residents: {}\n      clubs: { recurring: true }");
    const result = checkPlanDraft(draft, { current });
    expect(result.ok).toBe(true);
    expect(result.changedSections).toEqual(["spaces"]);
    if (result.ok) expect(summarizePlan(result.model).booking).toMatchObject({ slotMinutes: 90, types: ["single", "recurring"] });
  });

  it("reports added rules and actions as their own sections", () => {
    const draft = `${yaml.trimEnd()}\nactions:\n  wejdz:\n    label: Wejdź\n    who: customer\n    do:\n      - brama.open\nrules:\n  - name: Alert po awarii\n    when: brama.failed\n    do:\n      - dispatcher.alert: { text: Brama nie działa }\n`;
    const result = checkPlanDraft(draft, { current });
    expect(result.errors).toEqual([]);
    expect(result.changedSections).toEqual(["actions", "rules"]);
    if (result.ok) expect(summarizePlan(result.model)).toMatchObject({ actions: [{ name: "wejdz", who: "customer" }], rules: [{ name: "Alert po awarii", when: "brama.failed" }] });
  });

  it("lists the secrets each outgoing webhook reads, and none for plans compiled before they were tracked", () => {
    const draft = `${yaml.trimEnd()}\nwebhooks:\n  wynik:\n    receive: { ph: number }\n  zglos:\n    request: POST https://api.example.pl\n    headers: { X-Key: "{{ secrets.klucz }}" }\n`;
    const result = checkPlanDraft(draft, { current, secrets: [] });
    expect(result.warnings.map((w) => w.message)).toEqual([expect.stringContaining("Sekret „klucz”")]);
    if (!result.ok) throw new Error("plan should compile");
    expect(summarizePlan(result.model).webhooks).toEqual([{ name: "wynik", dir: "in", secrets: [] }, { name: "zglos", dir: "out", secrets: ["klucz"] }]);
    const legacy: Record<string, unknown> = { ...result.model.dsl.webhooks.zglos };
    delete legacy.secrets;
    const old = { ...result.model, dsl: { ...result.model.dsl, webhooks: { zglos: legacy as never } } };
    expect(summarizePlan(old).webhooks).toEqual([{ name: "zglos", dir: "out", secrets: [] }]);
  });

  it("compares meaning, not key order: a model read back from jsonb still counts as unchanged", () => {
    const reorder = (value: unknown): unknown => Array.isArray(value) ? value.map(reorder)
      : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, reorder(v)])) : value;
    const fromDb = reorder(current) as typeof current;
    expect(JSON.stringify(fromDb)).not.toBe(JSON.stringify(current));
    expect(checkPlanDraft(yaml, { current: fromDb }).changedSections).toEqual([]);
    expect(changedSections(fromDb, { ...current, booking: { ...current.booking, slotMinutes: 90 } })).toEqual(["spaces"]);
  });

  it("treats values like jsonb does: absent keys are absent, undefined in a list is null", () => {
    const withNote = { ...current, access: { ...current.access, valid: { ...current.access.valid, note: undefined } } };
    expect(changedSections(current, withNote as typeof current)).toEqual([]);
    const listWithHole = { ...current, resources: [...current.resources, undefined] };
    const listWithNull = { ...current, resources: [...current.resources, null] };
    expect(changedSections(listWithHole as never, listWithNull as never)).toEqual([]);
  });

  it("summarizes a plan for the panel: devices without telemetry, webhooks, schedules and messages", () => {
    const draft = `${yaml.replace("devices:\n", "devices:\n  bramka: { type: lock, driver: sim }\n").trimEnd()}\nextra_schedules:\n  liga: { label: Liga }\nwebhooks:\n  pogoda:\n    receive: { opad: number }\nmessages:\n  ticket: Do zobaczenia!\n`;
    const result = checkPlanDraft(draft, { current });
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const summary = summarizePlan(result.model);
    expect(summary.devices.find((d) => d.name === "bramka")).toEqual({ name: "bramka", driver: "sim", kind: "lock" });
    expect(summary.devices.find((d) => d.name === "brama")).toHaveProperty("battery");
    expect(summary).toMatchObject({ webhooks: [{ name: "pogoda", dir: "in" }], extraSchedules: [{ name: "liga", label: "Liga" }], messages: ["ticket"] });
    expect(summary.paths[0].points).toEqual([{ name: "brama", device: "brama" }, { name: "zaplecze", device: "zaplecze" }]);
    expect(result.warnings).toEqual([expect.objectContaining({ code: "warning", message: expect.stringContaining("„bramka” nie jest przypisane") })]);
  });

  it("ignores comments: same meaning, no changed sections", () => {
    expect(checkPlanDraft(`# komentarz operatora\n${yaml}`, { current }).changedSections).toEqual([]);
  });

  it("keeps the facility card from the CMS: the plan cannot rename or move the facility", () => {
    const result = checkPlanDraft(`facility:\n  name: Inna nazwa\n${yaml}`, { current });
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toMatchObject({ line: 1, message: expect.stringContaining("CMS") });
    const ok = checkPlanDraft(yaml, { current });
    if (ok.ok) expect(cardOf(ok.model)).toEqual(cardOf(current));
  });

  it("marks an unknown option on the line of its key", () => {
    const draft = yaml.replace("    slot: 60m", "    slot: 60m\n    max_slot: 3");
    const result = checkPlanDraft(draft, { current });
    expect(result.errors).toEqual([expect.objectContaining({ code: "dsl", line: lineOf(draft, "max_slot"), column: 5 })]);
  });

  it("builds the DSL dictionary from the catalog the validator uses", () => {
    const dictionary = planDictionary();
    expect(dictionary.map((section) => section.name)).toEqual(expect.arrayContaining(["spaces", "devices", "webhooks", "actions", "rules", "messages", "urządzenie: lock", "booking"]));
    const lock = dictionary.find((section) => section.name === "urządzenie: lock")!;
    expect(lock.fields.map((field) => field.name)).toEqual(["open", "lock", "hold_open"]);
    expect(dictionary.find((section) => section.name === "devices")!.fields.map((field) => field.name)).toContain("<nazwa>.driver");
  });
});
