import { z } from "zod";
import {
  Amount,
  FacilityType,
  LocalDate,
  LocalTime,
  Slug,
  SlotDto,
  SlotState,
  Weekday,
  WithServerNow,
  Iso,
} from "./common";

// GET /api/v1/facilities?type=orlik|sala|basen&date=YYYY-MM-DD
export const FacilitiesQuery = z.strictObject({
  type: FacilityType.optional(),
  date: LocalDate.optional(),
});
export type FacilitiesQuery = z.infer<typeof FacilitiesQuery>;

export const FacilityCard = z.object({
  slug: Slug,
  name: z.string(),
  type: FacilityType,
  school: z.object({ name: z.string(), district: z.string() }),
  address: z.string(),
  district: z.string(),
  disciplines: z.array(z.string()),
  amenities: z.array(z.string()),
  photoHue: z.number(),
  notice: z.string().optional(),
  /** Grosze za godzinę. */
  priceFromPerHour: Amount,
  slotMinutes: z.int().positive(),
  maxSlots: z.int().positive(),
  /** false: basen „wkrótce”, obiekt niegotowy do sprzedaży. */
  bookable: z.boolean(),
  /** Najwyżej 3 najbliższe wolne sloty od teraz. */
  nextFree: z.array(SlotDto).max(3),
});
export type FacilityCard = z.infer<typeof FacilityCard>;

export const FacilitiesResponse = WithServerNow.extend({ items: z.array(FacilityCard) });
export type FacilitiesResponse = z.infer<typeof FacilitiesResponse>;

// GET /api/v1/facilities/[slug]
export const FacilityDetail = FacilityCard.extend({
  description: z.string(),
  rulesMarkdown: z.string().optional(),
  mapPin: z.object({ x: z.number(), y: z.number() }),
  /** Kroki wejścia z planu, np. „Brama od ul. Husarskiej — wpisz PIN”. */
  entryPath: z.array(z.string()),
  bookingTypes: z.array(z.enum(["single", "recurring"])),
  leadMinutes: z.int().nonnegative(),
  horizonDays: z.int().positive(),
  seriesHorizonDays: z.int().nonnegative(),
  holdMinutes: z.int().positive(),
});
export type FacilityDetail = z.infer<typeof FacilityDetail>;

export const FacilityDetailResponse = FacilityDetail.extend(WithServerNow.shape);
export type FacilityDetailResponse = z.infer<typeof FacilityDetailResponse>;

// GET /api/v1/facilities/[slug]/availability?from=YYYY-MM-DD&days=7   (days ≤ 14)
export const AvailabilityQuery = z.strictObject({
  from: LocalDate,
  days: z.coerce.number().int().min(1).max(14).default(7),
});
export type AvailabilityQuery = z.infer<typeof AvailabilityQuery>;

export const AvailabilityResponse = WithServerNow.extend({
  days: z.array(z.object({ date: LocalDate, slots: z.array(SlotDto) })),
});
export type AvailabilityResponse = z.infer<typeof AvailabilityResponse>;

// POST /api/v1/facilities/[slug]/series-preview
export const SeriesPreviewRequest = z.strictObject({
  weekdays: z.array(Weekday).min(1).max(7),
  timeFrom: LocalTime,
  slots: z.int().min(1),
  dateFrom: LocalDate,
  dateTo: LocalDate,
});
export type SeriesPreviewRequest = z.infer<typeof SeriesPreviewRequest>;

export const SeriesOccurrenceDto = z.object({
  start: Iso,
  end: Iso,
  state: SlotState,
  amount: Amount.optional(),
  note: z.string().optional(),
});
export type SeriesOccurrenceDto = z.infer<typeof SeriesOccurrenceDto>;

export const SeriesPreviewResponse = WithServerNow.extend({
  occurrences: z.array(SeriesOccurrenceDto),
  /** Liczba i suma tylko wolnych terminów. */
  freeCount: z.int().nonnegative(),
  totalAmount: Amount,
});
export type SeriesPreviewResponse = z.infer<typeof SeriesPreviewResponse>;
