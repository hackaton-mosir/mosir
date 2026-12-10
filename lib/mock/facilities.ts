import type { Facility, School } from "./types";

export const SCHOOLS: readonly School[] = [
  { id: "sp-31", name: "Szkoła Podstawowa nr 31", district: "Czechów" },
  { id: "lo-9", name: "IX Liceum Ogólnokształcące", district: "Rury" },
] as const;

export const FACILITIES: readonly Facility[] = [
  {
    id: "orlik-husarska",
    slug: "orlik-husarska",
    name: "Orlik przy ul. Husarskiej",
    type: "orlik",
    schoolId: "sp-31",
    address: "ul. Husarska 7, Lublin",
    district: "Czechów",
    distanceKm: 0.8,
    slotMinutes: 60,
    maxSlots: 2,
    priceFrom: 80,
    disciplines: ["piłka nożna"],
    amenities: ["Szatnia", "Oświetlenie", "Sztuczna trawa", "Parking"],
    photoHue: 142,
    notice: "19.12 boisko zamknięte, wymiana siatek",
    mapPin: { x: 58, y: 42 },
    coords: { lat: 51.23489, lng: 22.49762 },
    pinLength: 4,
  },
  {
    id: "orlik-krasnicka",
    slug: "orlik-krasnicka",
    name: "Orlik Kraśnicka",
    type: "orlik",
    schoolId: "lo-9",
    address: "al. Kraśnicka 26, Lublin",
    district: "Rury",
    distanceKm: 1.2,
    slotMinutes: 60,
    maxSlots: 2,
    priceFrom: 90,
    disciplines: ["piłka nożna", "koszykówka"],
    amenities: ["Oświetlenie", "Kosz", "Szatnia"],
    photoHue: 96,
    mapPin: { x: 30, y: 60 },
    coords: { lat: 51.24553, lng: 22.51397 },
    pinLength: 6,
  },
  {
    id: "sala-husarska",
    slug: "sala-gimnastyczna-sp31",
    name: "Sala gimnastyczna SP 31",
    type: "sala",
    schoolId: "sp-31",
    address: "ul. Husarska 7, Lublin",
    district: "Czechów",
    distanceKm: 0.8,
    slotMinutes: 90,
    maxSlots: 2,
    priceFrom: 110,
    disciplines: ["siatkówka", "koszykówka", "badminton"],
    amenities: ["Szatnia", "Prysznice", "Siatki", "Trybuna"],
    photoHue: 28,
    mapPin: { x: 62, y: 46 },
    coords: { lat: 51.23541, lng: 22.49851 },
    pinLength: 4,
  },
  {
    id: "sala-rury",
    slug: "sala-ix-lo",
    name: "Sala sportowa IX LO",
    type: "sala",
    schoolId: "lo-9",
    address: "ul. Wiejska 1, Lublin",
    district: "Rury",
    distanceKm: 2.4,
    slotMinutes: 60,
    maxSlots: 3,
    priceFrom: 95,
    disciplines: ["koszykówka", "tenis stołowy"],
    amenities: ["Szatnia", "Stoły do tenisa"],
    photoHue: 210,
    mapPin: { x: 24, y: 72 },
    coords: { lat: 51.22912, lng: 22.53031 },
    pinLength: 6,
  },
  {
    id: "basen-rury",
    slug: "basen-ix-lo",
    name: "Basen IX LO",
    type: "basen",
    schoolId: "lo-9",
    address: "ul. Wiejska 1, Lublin",
    district: "Rury",
    distanceKm: 2.5,
    slotMinutes: 60,
    maxSlots: 1,
    priceFrom: 140,
    disciplines: ["pływanie"],
    amenities: ["Tor 25 m", "Prysznice", "Suszarki"],
    photoHue: 195,
    mapPin: { x: 20, y: 76 },
    coords: { lat: 51.22871, lng: 22.52958 },
    pinLength: 6,
  },
] as const;

export function getFacility(id: string): Facility {
  const facility = FACILITIES.find((f) => f.id === id);
  if (!facility) throw new Error(`Nieznany obiekt: ${id}`);
  return facility;
}

export function getSchool(id: string): School {
  const school = SCHOOLS.find((s) => s.id === id);
  if (!school) throw new Error(`Nieznana szkoła: ${id}`);
  return school;
}

export const FACILITY_TYPE_LABEL: Record<Facility["type"], string> = {
  orlik: "Orlik",
  sala: "Sala",
  basen: "Basen",
};
