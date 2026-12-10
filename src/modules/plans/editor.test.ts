import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadDemoPlans } from "./demo";
import { changedSections, checkPlanDraft, planDictionary, summarizePlan, templateOf } from "./editor";
import { readPlanTemplates } from "./templates";

const templates = readPlanTemplates();
const current = loadDemoPlans()["orlik-husarska"];
const yaml = readFileSync(resolve(process.cwd(), "plans/demo/orlik-husarska.yaml"), "utf8");
const lineOf = (source: string, text: string) => source.split("\n").findIndex((line) => line.includes(text)) + 1;

describe("plan editor", () => {
  it("accepts the published plan unchanged and reports no changed sections", () => {
    const result = checkPlanDraft(yaml, { templates, current });
    expect(result).toMatchObject({ ok: true, errors: [], changedSections: [] });
  });

  it("lists the DSL sections whose meaning changed", () => {
    const draft = `${yaml.trimEnd()}\nbooking:\n  slot: 90m\n  types: [single, recurring]\n`;
    const result = checkPlanDraft(draft, { templates, current });
    expect(result.ok).toBe(true);
    expect(result.changedSections).toEqual(["booking"]);
    if (result.ok) expect(summarizePlan(result.model, templateOf(draft)).booking).toMatchObject({ slotMinutes: 90, types: ["single", "recurring"] });
  });

  it("compares meaning, not key order: a model read back from jsonb still counts as unchanged", () => {
    const reorder = (value: unknown): unknown => Array.isArray(value) ? value.map(reorder)
      : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).reverse().map(([k, v]) => [k, reorder(v)])) : value;
    const fromDb = reorder(current) as typeof current;
    expect(JSON.stringify(fromDb)).not.toBe(JSON.stringify(current));
    expect(checkPlanDraft(yaml, { templates, current: fromDb }).changedSections).toEqual([]);
    expect(changedSections(fromDb, { ...current, booking: { ...current.booking, slotMinutes: 90 } })).toEqual(["booking"]);
  });

  it("ignores comments: same meaning, no changed sections", () => {
    expect(checkPlanDraft(`# komentarz operatora\n${yaml}`, { templates, current }).changedSections).toEqual([]);
  });

  it("refuses a slug change and points at the slug line", () => {
    const draft = yaml.replace("slug: orlik-husarska", "slug: orlik-nowy");
    const result = checkPlanDraft(draft, { templates, current });
    expect(result.ok).toBe(false);
    expect(result.errors).toEqual([expect.objectContaining({ code: "invalid_value", line: lineOf(draft, "slug: orlik-nowy") })]);
  });

  it("refuses moving the facility to another school", () => {
    const result = checkPlanDraft(yaml.replace("school: sp-31", "school: lo-9"), { templates, current });
    expect(result.errors[0]?.message).toContain("sp-31");
  });

  it("marks an unknown field on the line of its key", () => {
    const draft = `${yaml.trimEnd()}\nbooking:\n  max_slot: 3\n`;
    const result = checkPlanDraft(draft, { templates, current });
    expect(result.errors).toEqual([expect.objectContaining({ code: "unknown_field", line: lineOf(draft, "max_slot"), column: 3 })]);
  });

  it("names the template a plan extends, even when the YAML is broken", () => {
    expect(templateOf(yaml)).toBe("orlik-samoobslugowy");
    expect(templateOf("extends: sala-z-obsluga\nfacility: [")).toBe("sala-z-obsluga");
    expect(templateOf("facility: {}")).toBeNull();
  });

  it("builds the DSL dictionary from the registered sections", () => {
    const dictionary = planDictionary();
    expect(dictionary.map((section) => section.name)).toEqual(expect.arrayContaining(["booking", "calendar", "devices", "paths", "settings"]));
    const booking = dictionary.find((section) => section.name === "booking")!;
    expect(booking.fields).toEqual(expect.arrayContaining([
      { name: "slot", type: "liczba | czas (30m, 2h, 7d)", required: true },
      expect.objectContaining({ name: "hold", type: expect.stringContaining("settings.<klucz>") }),
    ]));
    expect(dictionary.find((section) => section.name === "devices")!.fields.map((field) => field.name)).toContain("<nazwa>.driver");
  });
});
