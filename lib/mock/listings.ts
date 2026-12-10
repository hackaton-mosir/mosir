import { warsaw } from "./clock";
import type { Discipline } from "./types";

export interface Listing {
  readonly facilityId: string;
  readonly title: string;
  readonly nextFree: readonly string[];
}

const today = (time: string) => warsaw("2026-12-15", time);

export const LISTINGS: readonly Listing[] = [
  { facilityId: "orlik-husarska", title: "Orlik Husarska — boisko piłkarskie", nextFree: [today("19:00"), today("21:00"), warsaw("2026-12-16", "18:00")] },
  { facilityId: "sala-husarska", title: "Sala gimnastyczna SP 31", nextFree: [today("18:00"), today("19:30"), today("21:00")] },
  { facilityId: "orlik-krasnicka", title: "Orlik Kraśnicka — piłka i kosz", nextFree: [today("20:00"), today("21:00"), warsaw("2026-12-16", "17:00")] },
  { facilityId: "sala-rury", title: "Sala sportowa IX LO", nextFree: [today("18:00"), today("20:00"), today("21:00")] },
  { facilityId: "basen-rury", title: "Basen IX LO — tor 25 m", nextFree: [today("20:00"), warsaw("2026-12-16", "19:00"), warsaw("2026-12-17", "19:00")] },
] as const;

export const DISCIPLINE_TILES: readonly { readonly name: Discipline; readonly count: number }[] = [
  { name: "piłka nożna", count: 2 },
  { name: "koszykówka", count: 3 },
  { name: "siatkówka", count: 1 },
  { name: "badminton", count: 1 },
  { name: "pływanie", count: 1 },
  { name: "tenis stołowy", count: 1 },
] as const;

export const NEWS = [
  { id: "n1", date: "14 gru", title: "Orliki otwarte także w ferie — nowe godziny" },
  { id: "n2", date: "11 gru", title: "Basen IX LO dostępny dla mieszkańców od stycznia" },
  { id: "n3", date: "8 gru", title: "Jak działa PIN do bramy? Krótki poradnik" },
] as const;

export const SEARCH_SUGGESTIONS = [
  "Orlik dziś wieczorem",
  "Sala do siatkówki w weekend",
  "Basen po 19:00",
  "Czechów, do 1 km",
] as const;
