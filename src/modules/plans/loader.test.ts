import { describe, expect, it } from "vitest";
import { loadPlan } from "./loader";
import { validPlan } from "./fixture";
import type { PlanErrorCode } from "./types";

const load = (source = validPlan) => loadPlan(source, { templates: {} });
function error(source: string, code: PlanErrorCode, needle?: string) {
  const result = load(source);
  expect(result.ok).toBe(false);
  if (result.ok) throw new Error("Expected invalid plan");
  const found = result.errors.find((issue) => issue.code === code);
  expect(found, JSON.stringify(result.errors)).toBeDefined();
  expect(found!.line).toBeGreaterThan(0);
  expect(found!.column).toBeGreaterThan(0);
  if (needle) expect(found!.line).toBe(source.split("\n").findIndex((line) => line.includes(needle)) + 1);
  return found!;
}

describe("plan loader U-L1–U-L6", () => {
  it("compiles minutes, setting keys, resources and ordered access paths", () => {
    const result = load();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.model.booking).toMatchObject({ slotMinutes: 60, holdMinutes: 15, horizonDays: 30, recurring: { horizonDays: 180 } });
    expect(result.model.pricing.settingKey).toBe("cennik");
    expect(result.model.calendar.schoolSettingKeys).toEqual(["blokady"]);
    expect(result.model.access.paths[0].points).toEqual(["brama"]);
    expect(result.model.access.valid).toEqual({ beforeMinutes: 10, afterMinutes: 5 });
  });
  it("validates numeric setting defaults and limits", () => {
    const numericPlan = (value: string) => validPlan.replace("settings:\n", `settings:\n  dlugosc_pinu: { type: number, owner: operator, label: PIN, limits: { min: 4, max: 8 }, default: ${value} }\n`);
    expect(load(numericPlan("6")).ok).toBe(true);
    for (const value of ["3", "9", "4.5", '"6"']) error(numericPlan(value), "invalid_value");
  });
  it("reports syntax line, not just a generic parse error", () => {
    error("facility: [\n  nope: ]\n foo", "yaml_syntax");
  });
  it("unknown dispatch section has an actionable Polish error", () => {
    const issue = error(`${validPlan}lighting: { device: lamp }\n`, "unknown_section", "lighting:");
    expect(issue.message).toContain("Dyspozytor");
  });
  it("reports unknown fields on their actual line", () => {
    error(validPlan.replace("slot: 60m", "slot: 60m\n  slots: 2"), "unknown_field", "slots:");
  });
  it("reports invalid values on their actual line", () => {
    error(validPlan.replace("slot: 60m", "slot: 10m"), "invalid_value", "slot: 10m");
  });
  it("slot 50m is not aligned to 15m granularity", () => {
    error(validPlan.replace("slot: 60m", "slot: 50m"), "not_aligned", "slot: 50m");
  });
  it("rejects unknown setting types", () => {
    error(validPlan.replace("type: price_table", "type: coupon_list"), "unknown_setting_type", "type: coupon_list");
  });
  it("requires a price table and detects ambiguous implicit bindings", () => {
    const source = validPlan.replace("pricing: { table: settings.cennik }", "pricing: {}");
    error(source.replace(/  cennik:\n[\s\S]*?(?=  hold:)/, ""), "missing_setting", "pricing:");
    error(source.replace("  hold: { type: duration", "  drugi_cennik: { type: price_table, owner: operator, label: Drugi, default: [] }\n  hold: { type: duration"), "ambiguous_binding");
  });
  it("resolves setting references and checks their type", () => {
    error(validPlan.replace("table: settings.cennik", "table: settings.cenik"), "unknown_reference", "pricing:");
    error(validPlan.replace("table: settings.cennik", "table: settings.blokady"), "invalid_value", "pricing:");
  });
  it("validates points, devices, drivers, paths and PIN support", () => {
    error(validPlan.replace("points: [brama]", "points: [szkola]"), "unknown_reference", "points: [szkola]");
    error(validPlan.replace("device: zamek", "device: brak"), "unknown_reference", "device: brak");
    error(validPlan.replace("driver: sim", "driver: ttlock"), "unknown_driver", "driver: ttlock");
    error(validPlan.replace("kind: lock", "kind: switch"), "no_credential_strategy", "device: zamek");
    error(validPlan.replace("path: default", "path: brak"), "unknown_reference", "path: brak");
  });
  it("rejects weekly school/operator times in or across the DST window", () => {
    error(validPlan.replace('from: "08:00"', 'from: "02:30"'), "not_allowed_dst_window");
    error(validPlan.replace('from: "16:00"', 'from: "01:00"'), "not_allowed_dst_window");
  });
  it("merges nested maps, replaces lists, and leaves inputs untouched", () => {
    const child = "extends: base\nfacility:\n  name: Nowa nazwa\nbooking:\n  types: [single, recurring]\n  recurring: { min_occurrences: 4 }\n";
    const result = loadPlan(child, { templates: { base: validPlan } });
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    expect(result.model.name).toBe("Nowa nazwa");
    expect(result.model.booking.types).toEqual(["single", "recurring"]);
    expect(result.model.booking.recurring).toEqual({ horizonDays: 180, minOccurrences: 4 });
    expect(load().ok).toBe(true);
  });
  it("attributes inherited errors to the exact template line", () => {
    const template = validPlan.replace("slot: 60m", "slot: 50m");
    const result = loadPlan("extends: base\nbooking:\n  max_slots: 2\n", { templates: { base: template } });
    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("Expected invalid plan");
    expect(result.errors[0]).toMatchObject({ code: "not_aligned", file: "base", line: template.split("\n").findIndex((l) => l.includes("slot: 50m")) + 1 });
  });
  it("rejects absent templates, cyclic inheritance, aliases and non-map roots", () => {
    error("extends: missing", "unknown_template");
    const result = loadPlan("extends: a", { templates: { a: "extends: b", b: "extends: a" } });
    expect(result).toMatchObject({ ok: false, errors: [{ code: "unknown_template" }] });
    error("[]", "invalid_value");
    error("x: *absent", "yaml_syntax");
  });
});

describe("plan default validation", () => {
  it("rejects malformed or overlapping defaults with their YAML location", () => {
    error(validPlan.replace("price_per_hour: 12000", "price_per_hour: -1"), "invalid_value", "price_per_hour: -1");
    error(validPlan.replace('from: "08:00"', 'from: "99:00"'), "invalid_value");
    error(validPlan.replace('from: "16:00"', 'from: "29:00"'), "invalid_value");
  });
  it("applies duration declaration limits to the referenced hold", () => {
    error(validPlan.replace("default: 15 }", "default: 45, min: 5, max: 30 }"), "invalid_value", "default: 45");
  });
  it("infers an unambiguous price-table binding", () => {
    expect(load(validPlan.replace("pricing: { table: settings.cennik }", "pricing: {}")).ok).toBe(true);
  });
});
