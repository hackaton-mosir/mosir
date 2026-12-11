import type { Baseline } from "./aggregate";

/** Fixed illustrative reference for the four sellable pilot facilities; demo assumptions, not measurements. */
export const beforePilot: Readonly<Record<string, Baseline>> = {
  "orlik-husarska": { bookedHours: 60, sellableHours: 252, revenueGrosze: 540000, incidents: { TAMPER: 0, BRUTE_FORCE: 2, LOW_BATTERY: 2, OFFLINE: 3 } },
  "orlik-krasnicka": { bookedHours: 52, sellableHours: 252, revenueGrosze: 468000, incidents: { TAMPER: 0, BRUTE_FORCE: 1, LOW_BATTERY: 3, OFFLINE: 3 } },
  "sala-husarska": { bookedHours: 70, sellableHours: 279, revenueGrosze: 770000, incidents: { TAMPER: 0, BRUTE_FORCE: 1, LOW_BATTERY: 2, OFFLINE: 2 } },
  "sala-rury": { bookedHours: 65, sellableHours: 279, revenueGrosze: 715000, incidents: { TAMPER: 0, BRUTE_FORCE: 1, LOW_BATTERY: 2, OFFLINE: 3 } },
};
