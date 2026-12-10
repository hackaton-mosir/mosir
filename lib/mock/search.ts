import { formatTime } from "../format";
import { addDays } from "./clock";
import { FACILITY_TYPE_LABEL, getFacility, getSchool } from "./facilities";
import { LISTINGS } from "./listings";
import { getWeekAvailability, WEEK_START } from "./slots";

export const SEARCH_DATES = Array.from({ length: 7 }, (_, index) => addDays(WEEK_START, index));
export const SEARCH_TYPES = ["Orlik", "Sala", "Basen"];
export const AMENITIES = ["Szatnia", "Prysznice", "Oświetlenie", "Parking"];
export const DISCIPLINES = ["piłka nożna", "koszykówka", "siatkówka", "badminton", "pływanie", "tenis stołowy"];

export interface SearchFilters {
  readonly query: string;
  readonly date: string;
  readonly time: string;
  readonly price: string;
  readonly distance: string;
  readonly type: string;
  readonly discipline: string;
  readonly amenities: readonly string[];
}

export function readFilters(params: Pick<URLSearchParams, "get" | "getAll">): SearchFilters {
  return {
    query: params.get("q") ?? "",
    date: params.get("data") ?? WEEK_START,
    time: params.get("godzina") ?? "18:00",
    price: params.get("cena") ?? "",
    distance: params.get("km") ?? "",
    type: params.get("typ") ?? "",
    discipline: params.get("sport") ?? "",
    amenities: params.getAll("udogodnienie"),
  };
}

export function searchHref(href: string, filters: SearchFilters) {
  const values = { q: filters.query, data: filters.date, godzina: filters.time, cena: filters.price, km: filters.distance, typ: filters.type, sport: filters.discipline };
  const query = new URLSearchParams(Object.entries(values).filter(([key, value]) => value || key === "data" || key === "godzina"));
  for (const amenity of filters.amenities) query.append("udogodnienie", amenity);
  return `${href}?${query}`;
}

export function findListings(filters: SearchFilters, order: string, availability = getWeekAvailability) {
  const query = filters.query.trim().toLocaleLowerCase("pl");
  const rows = LISTINGS.flatMap((listing) => {
    const facility = getFacility(listing.facilityId);
    const type = FACILITY_TYPE_LABEL[facility.type];
    const searchText = [listing.title, facility.address, facility.district, getSchool(facility.schoolId).name, type, ...facility.disciplines].join(" ").toLocaleLowerCase("pl");
    if (query && !searchText.includes(query)) return [];
    if (filters.distance && facility.distanceKm > Number(filters.distance)) return [];
    if (filters.type && type !== filters.type) return [];
    if (filters.discipline && !facility.disciplines.some((discipline) => discipline === filters.discipline)) return [];
    if (!filters.amenities.every((amenity) => facility.amenities.includes(amenity))) return [];

    const availableSlots = availability(facility.id)
      .filter((day) => filters.date === "weekend" ? day.date === SEARCH_DATES[4] || day.date === SEARCH_DATES[5] : !filters.date || day.date >= filters.date)
      .flatMap((day) => day.slots)
      .filter((slot) => slot.state === "free" && formatTime(slot.start) >= filters.time &&
        (!filters.price || slot.price * 60 / facility.slotMinutes <= Number(filters.price)));
    if (!availableSlots.length) return [];

    return [{
      listing: { ...listing, nextFree: availableSlots.slice(0, 3).map((slot) => slot.start) },
      distance: facility.distanceKm,
      hourlyPrice: Math.min(...availableSlots.map((slot) => slot.price)) * 60 / facility.slotMinutes,
    }];
  });

  return rows.sort((a, b) => {
    if (order === "najtaniej") return a.hourlyPrice - b.hourlyPrice;
    if (order === "najwczesniej") return a.listing.nextFree[0].localeCompare(b.listing.nextFree[0]);
    return a.distance - b.distance;
  }).map(({ listing }) => listing);
}
