import type { FacilityModel } from "@/src/modules/plans";
import type { CapacityCalendar } from "../domain/aggregate";

/** Effective settings override defaults from the published plan, just as in the booking calendar. */
export function reportCalendar(model: FacilityModel, values: Record<string, unknown> = {}): CapacityCalendar {
  const value = (key?: string) => key ? values[key] ?? model.settings[key]?.default : undefined;
  return { zone: model.timezone,
    operator: (value(model.calendar.operatorHoursSettingKey) ?? []) as CapacityCalendar["operator"],
    school: model.calendar.schoolWeekly,
    schoolDaysOff: (value(model.calendar.schoolDaysOffSettingKey) ?? []) as string[],
    blocks: [...model.calendar.schoolSettingKeys.flatMap(key => (value(key) ?? []) as CapacityCalendar["blocks"]),
      ...((value(model.calendar.maintenanceSettingKey) ?? []) as CapacityCalendar["blocks"])],
  };
}
