import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "vitest";
import { loadPlan, readDemoCms } from "@/src/modules/plans";
import { lublinCatalog } from "./lublin-catalog";

describe("lublinCatalog", () => {
  const { schools, facilities } = lublinCatalog();

  test("is deterministic", () => {
    expect(lublinCatalog()).toEqual({ schools, facilities });
  });

  test("has unique school and facility slugs that do not clash with the pilot", () => {
    const pilot = ["orlik-husarska", "orlik-krasnicka", "sala-husarska", "sala-rury", "basen-rury", "sp-31", "lo-9"];
    const slugs = [...schools.map((s) => s.slug), ...facilities.map((f) => f.card.slug)];
    expect(new Set(slugs).size).toBe(slugs.length);
    expect(slugs.filter((slug) => pilot.includes(slug))).toEqual([]);
  });

  test("covers every facility type and stays inside Lublin", () => {
    expect(new Set(facilities.map((f) => f.card.type))).toEqual(new Set(["orlik", "sala", "basen"]));
    for (const { coords } of facilities) {
      expect(coords.lat).toBeGreaterThan(51.18);
      expect(coords.lat).toBeLessThan(51.3);
      expect(coords.lng).toBeGreaterThan(22.45);
      expect(coords.lng).toBeLessThan(22.68);
    }
  });

  test("every generated facility compiles against its template plan", () => {
    const cms = readDemoCms();
    for (const item of facilities) {
      const yaml = readFileSync(resolve(process.cwd(), "plans", "demo", `${item.template}.yaml`), "utf8");
      const result = loadPlan(yaml, { card: item.card, seed: { devices: cms[item.template]?.devices, settings: item.seed.settings } });
      expect(result.ok, item.card.slug).toBe(true);
    }
  });
});
