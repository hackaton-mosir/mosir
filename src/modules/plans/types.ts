export type WeekRule = { days: number[]; from: string; to: string };
export type SettingType = "weekly_schedule" | "date_blocks" | "date_list" | "price_table" | "duration";
export type SettingOwner = "school" | "operator";
export type SettingLimits = { min?: number; max?: number; granularity?: number };
export type SettingDeclaration = {
  key: string;
  type: SettingType;
  owner: SettingOwner;
  label: string;
  help: string;
  limits: SettingLimits;
  default: unknown;
};

/** Compiled, JSON-serializable plan. Durations are numeric, all setting bindings are bare keys. */
export type FacilityModel = {
  slug: string;
  urlSlug: string;
  name: string;
  type: "orlik" | "sala" | "basen";
  timezone: "Europe/Warsaw";
  school: string;
  address: string;
  description: string;
  amenities: string[];
  disciplines: string[];
  photoHue: number;
  resources: { name: string; capacityLabel: string }[];
  booking: {
    slotMinutes: number;
    granularityMinutes: number;
    maxSlots: number;
    leadMinutes: number;
    horizonDays: number;
    holdMinutes: number;
    holdSettingKey?: string;
    cancelUntilHours: number;
    maxActiveHoldsPerEmail: number;
    types: ("single" | "recurring")[];
    recurring: { horizonDays: number; minOccurrences: number };
  };
  calendar: {
    schoolWeekly: WeekRule[];
    schoolSettingKeys: string[];
    maintenanceSettingKey?: string;
    operatorHoursSettingKey: string;
    schoolDaysOffSettingKey?: string;
  };
  pricing: { settingKey: string; currency: "PLN" };
  access: {
    path: string;
    points: { name: string; device: string; position: number }[];
    paths: { name: string; points: string[]; label: string[] }[];
    devices: { name: string; driver: "sim"; kind: "lock" | "switch" | "intercom"; bring?: string; battery?: number }[];
    valid: { beforeMinutes: number; afterMinutes: number };
  };
  lighting?: { device: string };
  settings: Record<string, SettingDeclaration>;
};

export type PlanErrorCode =
  | "yaml_syntax" | "unknown_section" | "unknown_field" | "invalid_value"
  | "not_aligned" | "not_allowed_dst_window" | "unknown_setting_type"
  | "missing_setting" | "ambiguous_binding" | "unknown_reference"
  | "unknown_driver" | "no_credential_strategy" | "unknown_template";
export type PlanError = { code: PlanErrorCode; line: number; column: number; message: string; file?: string };
export type LoadPlanResult = { ok: true; model: FacilityModel } | { ok: false; errors: PlanError[] };
export type LoadPlanOptions = { templates: Record<string, string>; settingKeys?: readonly string[] };
