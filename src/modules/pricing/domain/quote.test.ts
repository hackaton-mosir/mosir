import { describe, expect, it } from "vitest";
import { localToInstant } from "@/src/core/time";
import { priceTableVersion, quote, type PriceTable } from "./quote";

const zone = "Europe/Warsaw";
const model = { kind: "hourly" } as const;
const at = (time: string, date = "2026-12-15") => localToInstant(date, time, zone);
const table: PriceTable = [
  { days: [2], from: "15:00", to: "18:00", price_per_hour: 8000 },
  { days: [2], from: "18:00", to: "22:00", price_per_hour: 12000 },
];
const priced = (from: string, to: string, rates = table) => quote(model, rates, { start: at(from), end: at(to) }, zone);

describe("hourly quotes", () => {
  it("U-P1 prices an hour at 12000 grosze", () => {
    expect(priced("19:00", "20:00")).toEqual({ amount: 12000, version: priceTableVersion(table) });
  });
  it("U-P2 crosses a rate boundary with 4000 + 12000", () => {
    expect(priced("17:30", "19:00")).toMatchObject({ amount: 16000 });
  });
  it("U-P3 rejects a missing chunk and half-open row end", () => {
    expect(priced("21:45", "22:15")).toEqual({ error: "no_price" });
    expect(priced("19:00", "20:00", [])).toEqual({ error: "no_price" });
    expect(priced("18:00", "18:15", [table[0]])).toEqual({ error: "no_price" });
  });
  it("rounds only once, half up, including half a grosz", () => {
    const rates = [{ ...table[1], price_per_hour: 1 }];
    expect(priced("19:00", "20:00", rates)).toMatchObject({ amount: 1 });
    expect(priced("19:00", "19:30", rates)).toMatchObject({ amount: 1 });
    expect(priced("19:00", "19:15", rates)).toMatchObject({ amount: 0 });
  });
  it("uses local Sunday rates on the spring DST day and prices real elapsed time", () => {
    const rates = [{ days: [7], from: "00:00", to: "24:00", price_per_hour: 12000 }];
    expect(quote(model, rates, { start: at("00:00", "2027-03-28"), end: at("24:00", "2027-03-28") }, zone))
      .toMatchObject({ amount: 23 * 12000 });
    expect(quote(model, rates, { start: at("00:00", "2027-10-31"), end: at("24:00", "2027-10-31") }, zone))
      .toMatchObject({ amount: 25 * 12000 });
  });
  it("changes local weekday at midnight", () => {
    const rates = [
      { days: [2], from: "23:45", to: "24:00", price_per_hour: 4000 },
      { days: [3], from: "00:00", to: "00:15", price_per_hour: 8000 },
    ];
    expect(quote(model, rates, { start: at("23:45"), end: at("00:15", "2026-12-16") }, zone))
      .toMatchObject({ amount: 3000 });
  });
  it("hashes canonical properties and days without mutating input", () => {
    const row = { days: [2, 1], from: "08:00", to: "22:00", price_per_hour: 100 };
    const reordered = { price_per_hour: 100, to: "22:00", from: "08:00", days: [1, 2] };
    expect(priceTableVersion([row])).toMatch(/^[a-f0-9]{64}$/);
    expect(priceTableVersion([row])).toBe(priceTableVersion([reordered]));
    expect(row.days).toEqual([2, 1]);
    expect(priceTableVersion([{ ...row, price_per_hour: 101 }])).not.toBe(priceTableVersion([row]));
  });
  it("allows free rows and rejects fractional, negative, unsafe and nonchunk prices/durations", () => {
    expect(priced("19:00", "20:00", [{ ...table[1], price_per_hour: 0 }])).toMatchObject({ amount: 0 });
    for (const price_per_hour of [-1, 1.5, Number.MAX_SAFE_INTEGER]) {
      expect(priced("19:00", "20:00", [{ ...table[1], price_per_hour }])).toEqual({ error: "no_price" });
    }
    for (const end of ["18:59", "19:00", "19:01"]) {
      expect(priced("19:00", end)).toEqual({ error: "no_price" });
    }
  });
});
