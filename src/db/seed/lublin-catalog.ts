/**
 * Fictional Lublin school facilities for a dense demo catalogue (map, search, lists).
 * Pure and deterministic: the same input always yields the same schools, slugs, prices and coordinates.
 */
import type { FacilityCard, FacilitySeed } from "@/src/modules/plans";

type FacilityType = "orlik" | "sala" | "basen";
type Coords = { lat: number; lng: number };

export interface CatalogSchool { readonly slug: string; readonly name: string; readonly address: string; readonly coords: Coords }
export interface CatalogFacility {
  readonly school: CatalogSchool;
  readonly template: string;
  readonly card: FacilityCard;
  readonly seed: FacilitySeed;
  readonly coords: Coords;
}

const SCHOOLS: readonly { readonly kind: string; readonly no: number; readonly street: string; readonly at: Coords }[] = [
  { kind: "SP", no: 2, street: "ul. Szczerbowskiego 1", at: { lat: 51.2462, lng: 22.5651 } },
  { kind: "SP", no: 5, street: "ul. Radzyńska 16", at: { lat: 51.2560, lng: 22.5640 } },
  { kind: "SP", no: 7, street: "ul. Kunickiego 115", at: { lat: 51.2238, lng: 22.5772 } },
  { kind: "SP", no: 10, street: "ul. Zbożowa 6", at: { lat: 51.2350, lng: 22.6050 } },
  { kind: "SP", no: 15, street: "ul. Lwowska 26", at: { lat: 51.2390, lng: 22.5830 } },
  { kind: "SP", no: 19, street: "ul. Pana Balcera 2", at: { lat: 51.2602, lng: 22.6062 } },
  { kind: "SP", no: 20, street: "ul. Wileńska 5", at: { lat: 51.2560, lng: 22.5310 } },
  { kind: "SP", no: 24, street: "ul. Pliszczyńska 12", at: { lat: 51.2715, lng: 22.5955 } },
  { kind: "SP", no: 28, street: "ul. Kurantowa 8", at: { lat: 51.2178, lng: 22.5106 } },
  { kind: "SP", no: 29, street: "ul. Bursaki 11", at: { lat: 51.2747, lng: 22.5510 } },
  { kind: "SP", no: 30, street: "ul. Ćwiklińskiej 2", at: { lat: 51.2654, lng: 22.5418 } },
  { kind: "SP", no: 32, street: "ul. Sierpińskiego 5", at: { lat: 51.2286, lng: 22.5157 } },
  { kind: "SP", no: 34, street: "ul. Szaserów 10", at: { lat: 51.2183, lng: 22.5498 } },
  { kind: "SP", no: 38, street: "ul. Rataja 7", at: { lat: 51.2225, lng: 22.5300 } },
  { kind: "SP", no: 40, street: "ul. Berylowa 7", at: { lat: 51.2148, lng: 22.5235 } },
  { kind: "SP", no: 42, street: "ul. Radości 13", at: { lat: 51.2348, lng: 22.4890 } },
  { kind: "SP", no: 43, street: "ul. Śliwińskiego 5", at: { lat: 51.2803, lng: 22.5402 } },
  { kind: "SP", no: 47, street: "ul. Nałkowskich 106", at: { lat: 51.2250, lng: 22.5410 } },
  { kind: "SP", no: 48, street: "ul. Hirszfelda 6", at: { lat: 51.2695, lng: 22.5180 } },
  { kind: "SP", no: 51, street: "ul. Jana Pawła II 4", at: { lat: 51.2310, lng: 22.5190 } },
  { kind: "SP", no: 53, street: "ul. Mełgiewska 28", at: { lat: 51.2470, lng: 22.6180 } },
  { kind: "SP", no: 55, street: "ul. Krężnicka 140", at: { lat: 51.2052, lng: 22.5640 } },
  { kind: "LO", no: 3, street: "ul. Lipowa 15", at: { lat: 51.2458, lng: 22.5555 } },
  { kind: "LO", no: 5, street: "ul. Plac Wolności 1", at: { lat: 51.2480, lng: 22.5585 } },
  { kind: "LO", no: 8, street: "ul. Słowackiego 5", at: { lat: 51.2520, lng: 22.5500 } },
  { kind: "LO", no: 10, street: "ul. Zbożowa 2", at: { lat: 51.2364, lng: 22.6080 } },
  { kind: "LO", no: 12, street: "ul. Rzeckiego 21", at: { lat: 51.2510, lng: 22.5110 } },
  { kind: "LO", no: 15, street: "ul. Kurantowa 10", at: { lat: 51.2190, lng: 22.5120 } },
  { kind: "LO", no: 21, street: "ul. Bursaki 4", at: { lat: 51.2758, lng: 22.5460 } },
  { kind: "LO", no: 24, street: "ul. Tymiankowa 1", at: { lat: 51.2560, lng: 22.4950 } },
];

const PROFILES: Record<FacilityType, {
  readonly templates: readonly string[];
  readonly names: (school: string) => string;
  readonly descriptions: readonly string[];
  readonly amenities: readonly (readonly string[])[];
  readonly disciplines: readonly (readonly string[])[];
  readonly hues: readonly number[];
  readonly price: { readonly base: number; readonly spread: number; readonly evening: number };
  readonly offset: Coords;
}> = {
  orlik: {
    templates: ["orlik-husarska", "orlik-krasnicka"],
    names: (school) => `Orlik przy ${school}`,
    descriptions: [
      "Boisko ze sztuczną trawą z oświetleniem LED. Wejście przez bramę na kod z biletu.",
      "Kompleks Orlik: boisko do piłki nożnej i wielofunkcyjne do koszykówki. Szatnia w kontenerze przy bramie.",
      "Ogrodzone boisko po remoncie nawierzchni, idealne na wieczorną gierkę 6 na 6.",
      "Boisko piłkarskie z piłkochwytami i trybunką na 50 osób. Parking od strony szkoły.",
    ],
    amenities: [["Oświetlenie", "Sztuczna trawa", "Szatnia"], ["Oświetlenie", "Kosz", "Szatnia", "Parking"], ["Sztuczna trawa", "Piłkochwyty", "Trybuna"]],
    disciplines: [["piłka nożna"], ["piłka nożna", "koszykówka"], ["piłka nożna", "siatkówka"]],
    hues: [96, 120, 142, 160],
    price: { base: 7000, spread: 3000, evening: 3000 },
    offset: { lat: 0.0007, lng: 0.0009 },
  },
  sala: {
    templates: ["sala-husarska", "sala-rury"],
    names: (school) => `Sala gimnastyczna ${school}`,
    descriptions: [
      "Pełnowymiarowa sala z boiskiem do siatkówki i dwoma koszami. Wejście boczne prowadzi tylko do części sportowej.",
      "Sala z parkietem, liniami do badmintona i futsalu. Szatnie z prysznicami.",
      "Kameralna sala do tenisa stołowego, zajęć fitness i treningów dzieci.",
      "Hala sportowa z trybuną na 120 miejsc, dzielona kotarą na dwa boiska.",
    ],
    amenities: [["Szatnia", "Prysznice", "Siatki"], ["Szatnia", "Stoły do tenisa"], ["Szatnia", "Prysznice", "Trybuna", "Nagłośnienie"]],
    disciplines: [["siatkówka", "koszykówka"], ["badminton", "tenis stołowy"], ["piłka nożna", "koszykówka", "siatkówka"], ["badminton", "siatkówka"]],
    hues: [12, 28, 210, 260, 330],
    price: { base: 8000, spread: 5000, evening: 0 },
    offset: { lat: -0.0004, lng: -0.0003 },
  },
  basen: {
    templates: ["basen-rury"],
    names: (school) => `Basen ${school}`,
    descriptions: [
      "Basen szkolny z torem 25 m i brodzikiem. Na każdej rezerwacji obecny ratownik.",
      "Kryta pływalnia 4 tory × 25 m, woda 27°C. Wynajem całego toru dla grupy.",
    ],
    amenities: [["Tor 25 m", "Prysznice", "Suszarki"], ["Tor 25 m", "Brodzik", "Sauna", "Prysznice"]],
    disciplines: [["pływanie"]],
    hues: [185, 195, 205],
    price: { base: 12000, spread: 6000, evening: 0 },
    offset: { lat: -0.0008, lng: 0.0006 },
  },
};

const HOURS = [
  [{ days: [1, 2, 3, 4, 5], from: "16:00", to: "22:00" }, { days: [6, 7], from: "08:00", to: "22:00" }],
  [{ days: [1, 2, 3, 4, 5], from: "15:00", to: "22:30" }, { days: [6, 7], from: "08:30", to: "22:00" }],
  [{ days: [1, 2, 3, 4, 5], from: "16:30", to: "21:30" }, { days: [6, 7], from: "09:00", to: "20:00" }],
];
const FREE_DAYS = ["2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31"];
const PRICE_STEP = 500;

const pick = <T>(items: readonly T[], n: number): T => items[n % items.length];
const typesFor = (i: number): FacilityType[] =>
  [...(i % 4 !== 3 ? ["orlik" as const] : []), ...(i % 5 !== 4 ? ["sala" as const] : []), ...(i % 4 === 0 ? ["basen" as const] : [])];

function schoolOf(entry: (typeof SCHOOLS)[number]): CatalogSchool {
  const prefix = entry.kind === "SP" ? "sp" : "lo";
  const name = entry.kind === "SP" ? `Szkoła Podstawowa nr ${entry.no}` : `${roman(entry.no)} Liceum Ogólnokształcące`;
  return { slug: `${prefix}-${entry.no}-lublin`, name, address: `${entry.street}, Lublin`, coords: entry.at };
}

function roman(n: number): string {
  const table: [number, string][] = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  return table.reduce((acc, [value, glyph]) => ({ rest: acc.rest % value, out: acc.out + glyph.repeat(Math.floor(acc.rest / value)) }),
    { rest: n, out: "" }).out;
}

function shortName(entry: (typeof SCHOOLS)[number]): string {
  return entry.kind === "SP" ? `SP ${entry.no}` : `${roman(entry.no)} LO`;
}

function priceTable(type: FacilityType, n: number, hours: (typeof HOURS)[number]) {
  const { base, spread, evening } = PROFILES[type].price;
  const day = base + (Math.round(((n * 37) % spread) / PRICE_STEP) * PRICE_STEP);
  const open = hours.reduce((min, h) => (h.from < min ? h.from : min), "23:59");
  const close = hours.reduce((max, h) => (h.to > max ? h.to : max), "00:00");
  const all = [1, 2, 3, 4, 5, 6, 7];
  if (!evening) return [{ days: all, from: open, to: close, price_per_hour: day }];
  return [{ days: all, from: open, to: "18:00", price_per_hour: day }, { days: all, from: "18:00", to: close, price_per_hour: day + evening }];
}

export function lublinCatalog(): { schools: CatalogSchool[]; facilities: CatalogFacility[] } {
  const schools = SCHOOLS.map(schoolOf);
  const facilities = SCHOOLS.flatMap((entry, i) => typesFor(i).map((type, j) => {
    const n = i * 3 + j;
    const profile = PROFILES[type];
    const school = schools[i];
    const slug = `${type}-${school.slug.replace(/-lublin$/, "")}`;
    const hours = pick(HOURS, n);
    const card: FacilityCard = {
      slug, urlSlug: slug, name: profile.names(shortName(entry)), type, school: school.slug, address: school.address,
      description: pick(profile.descriptions, n), amenities: [...pick(profile.amenities, n)],
      disciplines: [...pick(profile.disciplines, n)], photoHue: pick(profile.hues, n),
    };
    const settings = {
      dlugosc_pinu: n % 2 ? 6 : 4, godziny_dostepnosci: hours, blokady_szkoly: [], przerwy_serwisowe: [],
      dni_wolne_od_szkoly: FREE_DAYS, cennik: priceTable(type, n, hours), czas_na_platnosc: 15,
    };
    return { school, template: pick(profile.templates, n), card, seed: { settings },
      coords: { lat: entry.at.lat + profile.offset.lat, lng: entry.at.lng + profile.offset.lng } };
  }));
  return { schools, facilities };
}
