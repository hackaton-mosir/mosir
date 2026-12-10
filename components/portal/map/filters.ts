import type { SearchFilters } from "@/lib/portal/types";
import { searchHref } from "../search/query";
import type { MapFilterLink } from "./MapExplorer";

const TYPES = [undefined, "Orlik", "Sala", "Basen"] as const;

/** Type chips for the map; every link keeps the remaining filters and lands on /mapa. */
export function mapFilterLinks(filters: SearchFilters): MapFilterLink[] {
  return TYPES.map((type) => ({
    label: type ?? "Wszystkie",
    href: searchHref({ ...filters, type }, "/mapa"),
    active: filters.type === type,
  }));
}
