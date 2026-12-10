import { describe, expect, it } from "vitest";
import { FACILITIES } from "@/lib/mock/facilities";
import { eachLocalDay, weekdayOf } from "@/src/core/time";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DemoPlanError, loadDemoPlans } from "./demo";

const plans = loadDemoPlans();
describe("demo plans", () => {
  it("loads exactly the five mock facilities and preserves their routing metadata", () => {
    expect(Object.keys(plans).sort()).toEqual(FACILITIES.map((f) => f.id).sort());
    for (const facility of FACILITIES) {
      expect(plans[facility.id]).toMatchObject({
        slug: facility.id, urlSlug: facility.slug, name: facility.name, type: facility.type,
        school: facility.schoolId, address: facility.address, amenities: facility.amenities,
        disciplines: facility.disciplines, photoHue: facility.photoHue,
      });
      expect(plans[facility.id].settings.dlugosc_pinu).toMatchObject({
        type: "number", owner: "school", limits: { min: 4, max: 8 }, default: facility.pinLength,
      });
      const prices = plans[facility.id].settings.cennik;
      expect(prices.type).toBe("price_table");
      if (prices.type === "price_table") expect(Math.min(...prices.default.map((row) => row.price_per_hour))).toBe(facility.priceFrom * 100);
    }
  });
  it("has the S1 two-lock path and 120 PLN evening price", () => {
    expect(plans["orlik-husarska"].access.paths[0].points).toEqual(["brama", "zaplecze"]);
    const price = plans["orlik-husarska"].settings.cennik;
    if (price.type !== "price_table") throw new Error("Expected price table");
    expect(price.default.find((row) => row.from === "18:00")?.price_per_hour).toBe(12000);
    expect(plans["orlik-husarska"].booking.holdMinutes).toBe(15);
  });
  it("uses school blocking and the Christmas holidays on outdoor facilities too", () => {
    for (const model of Object.values(plans)) {
      expect(model.calendar.schoolWeekly).toEqual([{ days: [1, 2, 3, 4, 5], from: "08:00", to: "15:00" }]);
      const daysOff = model.settings.dni_wolne_od_szkoly;
      if (daysOff.type !== "date_list") throw new Error("Expected dates");
      expect(daysOff.default).toHaveLength(9);
      expect(daysOff.default[0]).toBe("2026-12-23");
      expect(daysOff.default[8]).toBe("2026-12-31");
    }
  });
  it("S4 has exactly two school exceptions and two operator closures", () => {
    const model = plans["sala-husarska"];
    expect(model.booking).toMatchObject({ slotMinutes: 90, types: ["single", "recurring"] });
    const school = model.settings.blokady_szkoly;
    const maintenance = model.settings.przerwy_serwisowe;
    if (school.type !== "date_blocks" || maintenance.type !== "date_blocks") throw new Error("Expected blocks");
    expect(school.default.map((b) => b.from.slice(0, 10))).toEqual(["2026-12-17", "2027-01-14"]);
    expect(maintenance.default.map((b) => b.from.slice(0, 10))).toEqual(["2026-12-24", "2026-12-31"]);
    const occurrences = eachLocalDay("2026-12-15", "2027-01-28").filter((date) => [2, 4].includes(weekdayOf(date)));
    const blocks = [...school.default, ...maintenance.default];
    const blockedDates = occurrences.filter((date) => blocks.some((block) => block.from < `${date}T19:30` && `${date}T18:00` < block.to));
    expect(occurrences).toHaveLength(14);
    expect(blockedDates).toEqual(["2026-12-17", "2026-12-24", "2026-12-31", "2027-01-14"]);
    expect(occurrences.length - blockedDates.length).toBe(10);
    expect(model.access.devices.find((device) => device.name === "wejscie_boczne")?.kind).toBe("lock");
    const hours = model.settings.godziny_dostepnosci;
    if (hours.type !== "weekly_schedule") throw new Error("Expected hours");
    const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    const weekday = hours.default.find((rule) => rule.days.includes(2))!;
    const saturday = hours.default.find((rule) => rule.days.includes(6))!;
    expect((18 * 60 - minutes(weekday.from)) % model.booking.slotMinutes).toBe(0);
    expect((10 * 60 - minutes(saturday.from)) % model.booking.slotMinutes).toBe(0);
  });
  it("S6–S8 has battery 18%, technician supplies, light switch and intercom", () => {
    const { devices } = plans["orlik-krasnicka"].access;
    expect(devices.find((device) => device.name === "brama")).toMatchObject({ battery: 18, kind: "lock" });
    expect(devices.find((device) => device.name === "brama")?.bring).toContain("baterie");
    expect(devices.find((device) => device.name === "swiatlo")?.kind).toBe("switch");
    expect(devices.find((device) => device.name === "domofon")?.kind).toBe("intercom");
  });
  it("keeps pool sales disabled", () => {
    expect(plans["basen-rury"].booking.types).toEqual([]);
    expect(plans["basen-rury"].description.toLowerCase()).toContain("wkrótce");
  });
});

describe("demo plan loading", () => {
  const demo = (files: Record<string, string>) => {
    const root = mkdtempSync(join(tmpdir(), "mosir-plans-"));
    mkdirSync(join(root, "demo"));
    for (const [name, text] of Object.entries(files)) writeFileSync(join(root, "demo", name), text);
    return root;
  };
  const cms = "hala:\n  card: { slug: hala, urlSlug: hala, name: Hala, type: sala, school: sp-31, address: X, description: '', amenities: [], disciplines: [], photoHue: 0 }\n";

  it("stops the seed with the file, line and reason when a demo plan is invalid", () => {
    const root = demo({ "cms.yaml": cms, "hala.yaml": "spaces:\n  hala: { slot: 50m }\n" });
    expect(() => loadDemoPlans(root)).toThrow(DemoPlanError);
    expect(() => loadDemoPlans(root)).toThrow(/hala\.yaml:2:\d+ slot: wielokrotność 15 minut/);
  });

  it("refuses a demo plan without its facility card in cms.yaml", () => {
    const root = demo({ "cms.yaml": cms, "basen.yaml": "spaces:\n  basen: { slot: 60m }\n" });
    expect(() => loadDemoPlans(root)).toThrow("Brak karty obiektu basen w plans/demo/cms.yaml");
  });
});
