import { z } from "zod";
import { Iso } from "./common";

export const SettingType = z.enum([
  "weekly_schedule",
  "date_blocks",
  "date_list",
  "price_table",
  "duration",
  /** Liczba z limitami, np. `dlugosc_pinu` (4–8 cyfr). */
  "number",
]);
export type SettingType = z.infer<typeof SettingType>;

export const SettingOwner = z.enum(["school", "operator"]);
export type SettingOwner = z.infer<typeof SettingOwner>;

// GET /api/v1/panel/facilities/[id]/settings
export const SettingItem = z.object({
  key: z.string(),
  type: SettingType,
  label: z.string(),
  help: z.string().optional(),
  owner: SettingOwner,
  editable: z.boolean(),
  value: z.unknown(),
  version: z.int().nonnegative(),
  limits: z.object({ min: z.number().optional(), max: z.number().optional() }).optional(),
});
export type SettingItem = z.infer<typeof SettingItem>;

export const SettingsResponse = z.object({ items: z.array(SettingItem) });
export type SettingsResponse = z.infer<typeof SettingsResponse>;

// PUT /api/v1/panel/facilities/[id]/settings/[key] { value, expectedVersion } → { version, conflicts }
export const UpdateSettingRequest = z.strictObject({
  value: z.unknown(),
  expectedVersion: z.int().nonnegative(),
});
export type UpdateSettingRequest = z.infer<typeof UpdateSettingRequest>;

export const UpdateSettingResponse = z.object({
  version: z.int().positive(),
  /** Ile terminów stało się kolizyjnych (S3: „1 rezerwacja dostała propozycję zmiany”). */
  conflicts: z.int().nonnegative(),
});
export type UpdateSettingResponse = z.infer<typeof UpdateSettingResponse>;

// GET /api/v1/panel/facilities/[id]/reservations?from&to
export const WeekView = z.object({
  blocks: z.array(
    z.object({
      start: Iso,
      end: Iso,
      kind: z.enum(["school", "maintenance"]),
      note: z.string().optional(),
    }),
  ),
  occurrences: z.array(
    z.object({
      id: z.uuid(),
      reservationShortCode: z.string(),
      start: Iso,
      end: Iso,
      status: z.string(),
      paymentStatus: z.string(),
      holdExpiresAt: Iso.optional(),
    }),
  ),
});
export type WeekView = z.infer<typeof WeekView>;

// POST /api/v1/panel/session { userId } (tylko DEV_MODULES=1: logowanie wyborem z listy)
export const StaffRole = z.enum(["operator", "school_admin"]);
export type StaffRole = z.infer<typeof StaffRole>;

export const PanelLoginRequest = z.strictObject({ userId: z.uuid() });
export type PanelLoginRequest = z.infer<typeof PanelLoginRequest>;
