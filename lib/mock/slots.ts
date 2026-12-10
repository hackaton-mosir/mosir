import { MOCK_NOW, addDays, addMinutes, warsaw } from "./clock";
import { getFacility } from "./facilities";
import { LISTINGS } from "./listings";
import type { Facility, DayAvailability, Slot, SlotState } from "./types";

export const WEEK_START = "2026-12-15";
const DAYS_IN_STRIP = 7;
/** Przerwa operatora na Orliku Husarska (por. notice obiektu). */
const MAINTENANCE_DAY = "2026-12-19";
const MAINTENANCE_NOTE = "wymiana siatek";

/** Zajęte terminy (data → godziny rozpoczęcia) */
const TAKEN: Readonly<Record<string, readonly string[]>> = {
  "2026-12-15": ["18:00", "20:00"],
  "2026-12-16": ["19:00"],
  "2026-12-17": ["18:00", "19:00"],
  "2026-12-18": ["20:00"],
  "2026-12-20": ["10:00", "11:00"],
  "2026-12-21": ["18:00"],
};

/** Zajęcia szkolne po lekcjach (SKS) */
const SCHOOL: Readonly<Record<string, readonly string[]>> = {
  "2026-12-15": ["16:00"],
  "2026-12-17": ["16:00"],
};

function isWeekend(date: string): boolean {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return day === 0 || day === 6;
}

function startTimes(date: string): readonly string[] {
  const [from, to] = isWeekend(date) ? [8, 19] : [16, 21];
  return Array.from({ length: to - from + 1 }, (_, i) => `${String(from + i).padStart(2, "0")}:00`);
}

function priceFor(date: string, time: string): number {
  if (isWeekend(date)) return 100;
  return Number(time.slice(0, 2)) < 17 ? 80 : 120;
}

function stateFor(date: string, time: string, start: string): { state: SlotState; note?: string } {
  if (date === MAINTENANCE_DAY) return { state: "maintenance", note: MAINTENANCE_NOTE };
  if (SCHOOL[date]?.includes(time)) return { state: "school", note: "zajęcia SKS" };
  if (new Date(start) <= new Date(MOCK_NOW)) return { state: "too_soon" };
  if (TAKEN[date]?.includes(time)) return { state: "taken" };
  return { state: "free" };
}

function buildDay(date: string, facility: Facility): DayAvailability {
  if (facility.id === "orlik-husarska") {
    return { date, slots: startTimes(date).map((time) => {
      const start = warsaw(date, time);
      return { id: `${date}T${time}`, start, end: addMinutes(start, facility.slotMinutes), ...stateFor(date, time, start), price: priceFor(date, time) };
    }) };
  }

  const weekend = isWeekend(date);
  const from = warsaw(date, weekend ? "08:00" : "15:00");
  const count = Math.floor((weekend ? 720 : 420) / facility.slotMinutes);
  const listed = LISTINGS.find((listing) => listing.facilityId === facility.id)?.nextFree ?? [];
  const slots = Array.from({ length: count }, (_, index): Slot => {
    const start = addMinutes(from, index * facility.slotMinutes);
    const end = addMinutes(start, facility.slotMinutes);
    const schoolNote = facility.id !== "sala-husarska" ? undefined
      : date === "2026-12-19" && start < warsaw(date, "14:00") ? "dzień otwarty szkoły"
      : date === "2026-12-17" && start < warsaw(date, "19:30") && end > warsaw(date, "18:00") ? "jasełka"
      : undefined;
    const state: SlotState = schoolNote ? "school" : start <= new Date(MOCK_NOW).toISOString() ? "too_soon"
      : date === WEEK_START && !listed.includes(start) ? "taken" : "free";
    const price = facility.id === "sala-husarska" ? 130 : facility.priceFrom;
    return { id: start, start, end, state, price, ...(schoolNote && { note: schoolNote }) };
  });
  return { date, slots };
}

/** Dostępność Orlika Husarska na 7 dni — pasek dni w ogłoszeniu. */
export function getWeekAvailability(facilityId = "orlik-husarska"): readonly DayAvailability[] {
  const facility = getFacility(facilityId);
  return Array.from({ length: DAYS_IN_STRIP }, (_, i) =>
    buildDay(addDays(WEEK_START, i), facility),
  );
}

/** Pierwsze wolne terminy w danym dniu (do kart z godzinami). */
export function firstFreeSlots(day: DayAvailability, count = 3): readonly Slot[] {
  return day.slots.filter((s) => s.state === "free").slice(0, count);
}
