import { createHash } from "node:crypto";
import { addMinutes, instantToLocal, timeToMinutes, type Instant, type LocalTime } from "@/src/core/time";

export type PricingModel = { kind: "hourly" };
export type PriceTable = {
  days: number[]; from: LocalTime; to: LocalTime; price_per_hour: number;
}[];
export type QuoteResult = { amount: number; version: string } | { error: "no_price" };

/** Fixed property order canonicalizes JSON object keys; array order retains row precedence. */
export function priceTableVersion(table: PriceTable): string {
  const canonical = table.map((row) => ({
    days: [...new Set(row.days)].sort((a, b) => a - b),
    from: row.from, to: row.to, price_per_hour: row.price_per_hour,
  }));
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

/** Real elapsed 15-minute chunks, with local rates sampled at each chunk's start. */
export function quote(
  model: PricingModel, table: PriceTable, period: { start: Instant; end: Instant }, zone: string,
): QuoteResult {
  const durationMinutes = (period.end.getTime() - period.start.getTime()) / 60_000;
  if (model.kind !== "hourly" || !Number.isInteger(durationMinutes) ||
    durationMinutes <= 0 || durationMinutes % 15 !== 0) return { error: "no_price" };
  let rateMinutes = 0;
  for (let start = period.start; start < period.end; start = addMinutes(start, 15)) {
    const local = instantToLocal(start, zone);
    const row = table.find((row) => row.days.includes(local.weekday) &&
      timeToMinutes(row.from) <= local.minutes && local.minutes < timeToMinutes(row.to));
    if (!row || !Number.isSafeInteger(row.price_per_hour) || row.price_per_hour < 0) {
      return { error: "no_price" };
    }
    rateMinutes += row.price_per_hour * 15;
    if (!Number.isSafeInteger(rateMinutes)) return { error: "no_price" };
  }
  // Integer half-up, avoiding any per-chunk rounding or floating point monetary sum.
  const whole = Math.floor(rateMinutes / 60);
  const amount = whole + (rateMinutes % 60 >= 30 ? 1 : 0);
  return { amount, version: priceTableVersion(table) };
}
