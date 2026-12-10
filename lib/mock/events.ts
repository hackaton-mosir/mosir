import { warsaw } from "./clock";
import type { EngineEvent } from "./types";

const at = (time: string) => warsaw("2026-12-15", time);

export const EVENTS: readonly EngineEvent[] = [
  { id: "e10", at: at("17:38"), severity: "error", text: "Zamek „Wejście boczne — sala SP 31” offline od 12 min" },
  { id: "e9", at: at("17:31"), severity: "success", text: "Płatność 120 zł potwierdzona — Orlik Husarska, wt 19:00" },
  { id: "e8", at: at("17:30"), severity: "info", text: "Kod 4821 wgrany do 2 zamków (18:50–20:05)" },
  { id: "e7", at: at("17:24"), severity: "warning", text: "Hold wygasł — Orlik Kraśnicka, śr 18:00 wraca do puli" },
  { id: "e6", at: at("17:10"), severity: "warning", text: "Konflikt: Dzień otwarty 19.12 koliduje z 1 rezerwacją" },
  { id: "e5", at: at("16:52"), severity: "info", text: "Blokada szkoły dodana: sob 19.12, 9:00–14:00" },
  { id: "e4", at: at("16:40"), severity: "success", text: "Zwrot 130 zł zlecony — rezerwacja m3P9" },
  { id: "e3", at: at("16:05"), severity: "info", text: "Seria s4W1: 11 terminów potwierdzonych, 3 pominięte" },
  { id: "e2", at: at("15:47"), severity: "info", text: "Cennik Orlika Husarska zmieniony (wieczór 120 zł)" },
  { id: "e1", at: at("15:30"), severity: "success", text: "Obiekty otwarte dla mieszkańców — koniec lekcji" },
] as const;

export const READINESS = [
  { facilityId: "orlik-husarska", ready: true, missing: [] },
  { facilityId: "sala-husarska", ready: false, missing: ["Uzupełnij cennik na weekend", "Przypisz zamek do wejścia bocznego"] },
  { facilityId: "basen-rury", ready: false, missing: ["Dodaj regulamin basenu"] },
] as const;
