import { quote, type PriceTable } from "./domain";
export { quote, priceTableVersion } from "./domain";
export type { PriceTable, QuoteResult } from "./domain";
export type PricingFacilityModel = { pricing: { settingKey: string }; timezone: string };
export function quoteFor(model: PricingFacilityModel, settingValues: Record<string, unknown>, period: { start: Date; end: Date }) {
  const table = settingValues[model.pricing.settingKey];
  return Array.isArray(table) ? quote({ kind: "hourly" }, table as PriceTable, period, model.timezone) : { error: "no_price" as const };
}
