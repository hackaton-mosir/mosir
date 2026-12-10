import { describe, expect, it } from "vitest";
import { loadPlan } from "./loader";
import { testCard, validPlan } from "./fixture";

const load = (source = validPlan, seed = {}) => loadPlan(source, { card: testCard, seed });
function model(source = validPlan, seed = {}) {
  const result = load(source, seed);
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return result.model;
}

describe("plan loader: DSL plan + CMS card → runtime model", () => {
  it("takes identity from the CMS card and behaviour from the plan", () => {
    const m = model();
    expect(m).toMatchObject({ slug: "orlik-test", name: "Orlik testowy", school: "sp-31", timezone: "Europe/Warsaw" });
    expect(m.resources).toEqual([{ name: "boisko", capacityLabel: "Całe boisko" }]);
    expect(m.booking).toMatchObject({ slotMinutes: 60, types: ["single"], holdMinutes: 15, holdSettingKey: "czas_na_platnosc", maxSlots: 2 });
    expect(m.dsl?.spaces.boisko.devices).toEqual(["brama", "swiatlo"]);
  });

  it("builds the entry path from the locks of the space, in order, and the light from its light", () => {
    const m = model();
    expect(m.access.paths).toEqual([{ name: "default", points: ["brama"], label: ["Brama: wpisz PIN z biletu."] }]);
    expect(m.access.devices.map((d) => [d.name, d.kind])).toEqual([["brama", "lock"], ["swiatlo", "switch"]]);
    expect(m.lighting).toEqual({ device: "swiatlo" });
  });

  it("gives every facility the built-in calendars, price list and payment time as CMS settings", () => {
    const m = model();
    expect(m.calendar).toMatchObject({ schoolSettingKeys: ["blokady_szkoly"], operatorHoursSettingKey: "godziny_dostepnosci",
      maintenanceSettingKey: "przerwy_serwisowe", schoolDaysOffSettingKey: "dni_wolne_od_szkoly" });
    expect(Object.keys(m.settings).sort()).toEqual(["blokady_szkoly", "cennik", "czas_na_platnosc", "dlugosc_pinu", "dni_wolne_od_szkoly", "godziny_dostepnosci", "przerwy_serwisowe"]);
    expect(m.settings.blokady_szkoly).toMatchObject({ owner: "school", type: "date_blocks" });
    expect(m.settings.cennik).toMatchObject({ owner: "school", type: "price_table" });
  });

  it("turns extra schedules and fields into CMS settings; closed_during blocks like school time", () => {
    const m = model(`${validPlan.replace("    slot: 60m", "    slot: 60m\n    closed_during: [liga]")}
extra_schedules:
  liga: { label: Mecze ligi }
  ratownicy: { label: Dyżury, owner: operator }
extra_fields:
  limit: { type: number, default: 2, label: Limit }
`);
    expect(m.settings.grafik_liga).toMatchObject({ type: "date_blocks", owner: "school", label: "Mecze ligi" });
    expect(m.settings.grafik_ratownicy).toMatchObject({ owner: "operator" });
    expect(m.settings.pole_limit).toMatchObject({ type: "number", default: 2 });
    expect(m.calendar.schoolSettingKeys).toEqual(["blokady_szkoly", "grafik_liga"]);
  });

  it("enables recurring bookings when any customer group may book them; no sell means sales are off", () => {
    expect(model(validPlan.replace("residents: {}", "residents: {}\n      clubs: { recurring: true }")).booking.types).toEqual(["single", "recurring"]);
    expect(model(validPlan.replace(/    sell:\n      residents: \{\}\n/, "")).booking.types).toEqual([]);
  });

  it("splits a space into numbered resources", () => {
    const m = model(validPlan.replace("    slot: 60m", "    slot: 60m\n    parts: 3"));
    expect(m.resources.map((r) => r.name)).toEqual(["boisko-1", "boisko-2", "boisko-3"]);
  });

  it("names resources the way the portal shows them: whole space, places, numbered parts", () => {
    const unlabeled = validPlan.replace("    label: Całe boisko\n", "");
    expect(model(unlabeled).resources).toEqual([{ name: "boisko", capacityLabel: "Boisko" }]);
    expect(model(unlabeled.replace("    slot: 60m", "    slot: 60m\n    places: 12")).resources).toEqual([{ name: "boisko", capacityLabel: "12 miejsc" }]);
    expect(model(validPlan.replace("    slot: 60m", "    slot: 60m\n    parts: 2\n    places: 8")).resources[1])
      .toEqual({ name: "boisko-2", capacityLabel: "Całe boisko: część 2 z 2, 8 miejsc" });
    expect(model(unlabeled.replace("    slot: 60m", "    slot: 60m\n    parts: 2")).resources[0])
      .toEqual({ name: "boisko-1", capacityLabel: "Boisko: część 1 z 2" });
  });

  it("tells the customer how to pass each entry, depending on how its device opens", () => {
    const m = model(`spaces:
  hala:
    slot: 60m
    devices: [kolowrot, drzwi_glowne, drzwi_sali, szafki, czujnik]
devices:
  kolowrot:     { type: turnstile, driver: gunnebo, accepts: qr }
  drzwi_glowne: { type: lock, driver: sim, accepts: pin }
  drzwi_sali:   { type: lock, driver: shelly }
  szafki:       { type: locker, driver: metra }
  czujnik:      { type: sensor, driver: sim }
`);
    expect(m.access.paths[0]).toEqual({ name: "default", points: ["kolowrot", "drzwi_glowne", "drzwi_sali"], label: [
      "Kolowrot: przyłóż kod QR z biletu.", "Drzwi glowne: wpisz PIN z biletu.", "Drzwi sali: otwórz przyciskiem z wiadomości.",
    ] });
    // Lockers and sensors have no simulator counterpart yet: they stay in the plan, not in the access setup.
    expect(m.access.devices.map((d) => [d.name, d.kind])).toEqual([["kolowrot", "lock"], ["drzwi_glowne", "lock"], ["drzwi_sali", "lock"]]);
    expect(m.lighting).toBeUndefined();
  });

  it("stores a duration field as a duration setting, other fields as numbers", () => {
    const m = model(`${validPlan}extra_fields:\n  przerwa: { type: duration, default: 30m, label: Przerwa }\n  oplata: { type: money, default: 5zł, label: Opłata }\n`);
    expect(m.settings.pole_przerwa).toMatchObject({ type: "duration", default: 30, help: expect.stringContaining("w minutach") });
    expect(m.settings.pole_oplata).toMatchObject({ type: "number", default: 5, help: expect.stringContaining("w złotych") });
  });

  it("takes initial setting values and device telemetry from CMS seed data, never from the plan", () => {
    const m = model(validPlan, { devices: { brama: { battery: 18, bring: "baterie AA" } }, settings: { dlugosc_pinu: 4 } });
    expect(m.access.devices[0]).toMatchObject({ battery: 18, bring: "baterie AA" });
    expect(m.settings.dlugosc_pinu).toMatchObject({ default: 4 });
  });

  it("returns DSL errors with lines instead of a model", () => {
    const result = load(validPlan.replace("driver: sim, accepts", "driver: tlock, accepts"));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toEqual([expect.objectContaining({ code: "dsl", line: 10, message: expect.stringContaining("tlock") })]);
  });
});
