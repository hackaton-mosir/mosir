import { z } from "zod";

// Wspólne cegiełki kontraktów. Czasy: ISO 8601 w UTC z `Z`. Kwoty: grosze (int).

/** Chwila w czasie, zawsze UTC z `Z`, np. `2026-12-15T18:00:00.000Z`. */
export const Iso = z.iso.datetime();
/** Data lokalna obiektu, `YYYY-MM-DD`. */
export const LocalDate = z.iso.date();
/** Godzina lokalna obiektu, `HH:MM`. */
export const LocalTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Godzina w formacie HH:MM");
/** Dzień tygodnia ISO: poniedziałek = 1, niedziela = 7. */
export const Weekday = z.int().min(1).max(7);
/** Kwota w groszach. */
export const Amount = z.int().nonnegative();
export const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const Email = z.email().max(254);

export const FacilityType = z.enum(["orlik", "sala", "basen"]);
export type FacilityType = z.infer<typeof FacilityType>;

export const SlotState = z.enum(["free", "taken", "school", "maintenance", "closed", "too_soon"]);
export type SlotState = z.infer<typeof SlotState>;

export const SlotDto = z.object({
  start: Iso,
  end: Iso,
  state: SlotState,
  amount: Amount.optional(),
  note: z.string().optional(),
});
export type SlotDto = z.infer<typeof SlotDto>;

/** Okres `[start, end)`. */
export const Period = z.object({ start: Iso, end: Iso });
export type Period = z.infer<typeof Period>;

/** Każda odpowiedź niesie zegar serwera, z którego przeglądarka liczy przesunięcie. */
export const WithServerNow = z.object({ serverNow: Iso });
