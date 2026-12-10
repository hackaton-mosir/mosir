import type { SlotDto } from "@/src/contracts/api";
import type { DaySlots, Slot } from "@/src/modules/calendar";

export function slotDto(slot: Slot): SlotDto {
  return { ...slot, start: slot.start.toISOString(), end: slot.end.toISOString() };
}

export function availabilityDto(days: DaySlots[]) {
  return { days: days.map((day) => ({ date: day.date, slots: day.slots.map(slotDto) })) };
}
