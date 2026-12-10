import { formatPrice } from "../format";
import type { Facility } from "./types";

/** „od 80 zł/h” albo „od 110 zł / 90 min” dla slotów innych niż godzinne. */
export function formatPriceFrom(facility: Pick<Facility, "priceFrom" | "slotMinutes">): string {
  const unit = facility.slotMinutes === 60 ? "/h" : ` / ${facility.slotMinutes} min`;
  return `od ${formatPrice(facility.priceFrom)}${unit}`;
}
