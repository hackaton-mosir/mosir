import {
  addLocalDays, addMinutes, instantToLocal, localToInstant, overlaps, weekdayOf,
  type Instant, type LocalDate, type LocalTime,
} from "@/src/core/time";

export type WeeklySchedule = { days: number[]; from: LocalTime; to: LocalTime }[];
export type Period = { start: Instant; end: Instant };
/** Entries supplied here are active database rows only. */
export type CalendarEntry = Period & {
  layer: 0 | 1;
  kind: "school" | "maintenance" | "booking";
  publicNote?: string | null;
  expiresAt?: Instant | null;
};
export type PeriodState = { state: "free" | "taken" | "school" | "maintenance"; note?: string };
export type Slot = Period & {
  state: PeriodState["state"] | "closed" | "too_soon";
  amount?: number;
  note?: string;
};
export type DaySlots = { date: LocalDate; slots: Slot[] };

/** School has priority even when several layer-0 entries overlap. */
export function checkPeriods(input: {
  periods: readonly Period[]; entries: readonly CalendarEntry[]; now: Instant;
}): PeriodState[] {
  return input.periods.map((period) => {
    const matches = input.entries.filter((entry) =>
      overlaps(period.start, period.end, entry.start, entry.end) &&
      (entry.layer === 0 || !entry.expiresAt || entry.expiresAt > input.now),
    );
    const block = matches.find((entry) => entry.layer === 0 && entry.kind === "school") ??
      matches.find((entry) => entry.layer === 0 && entry.kind === "maintenance");
    if (block) return {
      state: block.kind as "school" | "maintenance",
      ...(block.publicNote ? { note: block.publicNote } : {}),
    };
    return { state: matches.some((entry) => entry.layer === 1) ? "taken" : "free" };
  });
}

export type SlotGridInput = {
  days: LocalDate[];
  zone: string;
  operatorHours: WeeklySchedule;
  slotMinutes: number;
  entries: CalendarEntry[];
  now: Instant;
  leadMinutes: number;
  /** Inclusive last local date: local today + horizonDays. */
  horizonDays: number;
  price: (start: Instant, end: Instant) => number | null;
};

export function buildSlotGrid(input: SlotGridInput): DaySlots[] {
  if (!Number.isInteger(input.slotMinutes) || input.slotMinutes <= 0) {
    throw new RangeError("slotMinutes must be a positive integer");
  }
  const horizon = addLocalDays(instantToLocal(input.now, input.zone).date, input.horizonDays);
  const earliest = addMinutes(input.now, input.leadMinutes);
  return input.days.map((date) => {
    const periods: Period[] = [];
    for (const window of input.operatorHours.filter((row) => row.days.includes(weekdayOf(date)))) {
      const end = localToInstant(date, window.to, input.zone);
      for (let start = localToInstant(date, window.from, input.zone);
        addMinutes(start, input.slotMinutes) <= end;
        start = addMinutes(start, input.slotMinutes)) {
        periods.push({ start, end: addMinutes(start, input.slotMinutes) });
      }
    }
    const states = checkPeriods({ periods, entries: input.entries, now: input.now });
    const slots = periods.map((period, index): Slot => {
      const state = states[index];
      if (state.state !== "free") return { ...period, ...state };
      if (period.start < earliest) return { ...period, state: "too_soon" };
      if (date > horizon) return { ...period, state: "closed" };
      const amount = input.price(period.start, period.end);
      return amount === null ? { ...period, state: "closed" } : { ...period, state: "free", amount };
    });
    slots.sort((a, b) => a.start.getTime() - b.start.getTime());
    return { date, slots };
  });
}
