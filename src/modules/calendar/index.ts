export { freeSlots, checkPeriods, occupy, markConfirmed, release, setCalendarPricing } from "./app/calendar";
export type { CalendarPricing } from "./app/calendar";
export { recomputeBlocks, onSettingsChanged, extendHorizon } from "./app/blocks";
export { calendarConfig } from "./app/config";
export type { Period, PeriodState, DaySlots, Slot } from "./domain";
import { onSettingsChanged, extendHorizon } from "./app/blocks";
export const calendarModule = { name: "calendar", events: { "settings.changed": onSettingsChanged }, jobs: { "calendar.extend_horizon": extendHorizon } };
