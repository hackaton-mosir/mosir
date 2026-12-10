import type { Ctx } from "@/src/core/ctx";
import type { CalendarConfig } from "@/src/contracts/api/panel";
import { calendarModel } from "../db";

/** What the staff calendar editor needs to rebuild the school layer locally. */
export async function calendarConfig(ctx: Ctx, facilityId: string): Promise<CalendarConfig> {
  const { model } = await calendarModel(ctx.tx, facilityId);
  const { calendar } = model;
  return {
    timezone: model.timezone,
    schoolWeekly: calendar.schoolWeekly.map(({ days, from, to }) => ({ days, from, to })),
    keys: {
      schoolBlocks: calendar.schoolSettingKeys,
      maintenance: calendar.maintenanceSettingKey ?? null,
      schoolDaysOff: calendar.schoolDaysOffSettingKey ?? null,
      operatorHours: calendar.operatorHoursSettingKey,
    },
  };
}
