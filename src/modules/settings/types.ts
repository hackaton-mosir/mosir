/** DSL metadata retained for legacy extra fields; editing is scoped to the school admin. */
export type SettingOwner = "school" | "operator";
export type SettingType = "weekly_schedule" | "date_blocks" | "date_list" | "price_table" | "duration" | "number";
/** Date limits use the caller's business clock; validation never reads the wall clock. */
export type SettingLimits = {
  min?: number; max?: number; granularity?: number; today?: string; maxDaysAhead?: number;
};
export type SettingDeclaration = {
  [K in SettingType]: {
    key: string; type: K; owner: SettingOwner; label: string; help: string;
    limits: SettingLimits; default: SettingValues[K];
  }
}[SettingType];
export type WeeklySchedule = { days: number[]; from: string; to: string }[];
export type PriceTable = { days: number[]; from: string; to: string; price_per_hour: number }[];
export type DateBlockInput = {
  id?: string; from: string; to: string; note_internal?: string; note_public?: string;
};
export type DateBlock = DateBlockInput & { id: string };
export type SettingValues = {
  weekly_schedule: WeeklySchedule; date_blocks: DateBlockInput[]; date_list: string[];
  price_table: PriceTable; duration: number; number: number;
};
