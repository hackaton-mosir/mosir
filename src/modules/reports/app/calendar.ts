import type { FacilityModel } from "@/src/modules/plans";
import type { CapacityCalendar } from "../domain/aggregate";

/** Published plan defaults form a reproducible reference calendar, independent of live demo settings. */
export function reportCalendar(model: FacilityModel): CapacityCalendar {
  const value = (key?: string) => key ? model.settings[key]?.default : undefined;
  return { zone: model.timezone,
    operator: (value(model.calendar.operatorHoursSettingKey) ?? []) as CapacityCalendar["operator"],
    school: model.calendar.schoolWeekly,
    schoolDaysOff: (value(model.calendar.schoolDaysOffSettingKey) ?? []) as string[],
    blocks: [...model.calendar.schoolSettingKeys.flatMap(key => (value(key) ?? []) as CapacityCalendar["blocks"]),
      ...((value(model.calendar.maintenanceSettingKey) ?? []) as CapacityCalendar["blocks"])],
  };
}
