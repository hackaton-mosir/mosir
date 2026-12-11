export type WeekRule = { days: number[]; from: string; to: string };
import type { SettingDeclaration } from "@/src/modules/settings";
import type { DslModel } from "@/src/modules/dsl";
export type { SettingDeclaration, SettingLimits, SettingOwner, SettingType } from "@/src/modules/settings";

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
  /** Rules, actions, links, webhooks and messages of the plan (absent in plans published before the DSL). */
  dsl?: DslModel;
};

export type PlanErrorCode = "dsl" | "warning";
export type PlanError = { code: PlanErrorCode; line: number; column: number; message: string };
export type CompiledFacilityModel = FacilityModel & { dsl: DslModel };
export type LoadPlanResult = { ok: true; model: CompiledFacilityModel; warnings: PlanError[] } | { ok: false; errors: PlanError[]; warnings: PlanError[] };
/** Facility data owned by the CMS, never by the plan. */
export type FacilityCard = Pick<FacilityModel,
  "slug" | "urlSlug" | "name" | "type" | "school" | "address" | "description" | "amenities" | "disciplines" | "photoHue">;

/** CMS data that is not part of the plan: device telemetry and service notes, initial setting values. */
export type FacilitySeed = {
  devices?: Record<string, { battery?: number; bring?: string }>;
  settings?: Record<string, unknown>;
};

export type LoadPlanOptions = {
  card: FacilityCard; seed?: FacilitySeed;
  /** Secret names set in the CMS; without it `secrets.*` are not checked against the facility. */
  secrets?: readonly string[];
};
