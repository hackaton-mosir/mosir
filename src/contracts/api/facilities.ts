import { z } from "zod";
import {
  AmountSchema, BookingTypeSchema, IdSchema, IntervalShape, LocalDateSchema,
  LocalTimeSchema, ServerTimeShape,
} from "./common";

export const FacilityTypeSchema = z.enum(["orlik", "sala", "basen"]);
export const SlotStateSchema = z.enum([
  "free", "taken", "school", "maintenance", "closed", "too_soon",
]);
export const SlotDtoSchema = z.object({
  ...IntervalShape, state: SlotStateSchema,
  amount: AmountSchema.optional(), note: z.string().optional(),
});
export const FacilitiesQuerySchema = z.object({
  type: FacilityTypeSchema.optional(), date: LocalDateSchema.optional(),
}).strict();
export const FacilityCardSchema = z.object({
  slug: IdSchema, name: z.string(), type: FacilityTypeSchema,
  school: z.object({ name: z.string(), district: z.string() }),
  address: z.string(), district: z.string(),
  disciplines: z.array(z.string()), amenities: z.array(z.string()),
  photoHue: z.number(), notice: z.string().optional(),
  priceFromPerHour: AmountSchema, slotMinutes: z.number().int().positive(),
  maxSlots: z.number().int().positive(), bookable: z.boolean(),
  nextFree: z.array(SlotDtoSchema).max(3),
});
export const FacilitiesResponseSchema = z.object({
  ...ServerTimeShape, items: z.array(FacilityCardSchema),
});
export const FacilityDetailSchema = FacilityCardSchema.extend({
  description: z.string(), rulesMarkdown: z.string().optional(),
  mapPin: z.object({ x: z.number(), y: z.number() }),
  entryPath: z.array(z.string()), bookingTypes: z.array(BookingTypeSchema),
  leadMinutes: z.number().int().nonnegative(), horizonDays: z.number().int().positive(),
  seriesHorizonDays: z.number().int().positive(), holdMinutes: z.number().int().positive(),
});
export const FacilityDetailResponseSchema = FacilityDetailSchema.extend(ServerTimeShape);
export const AvailabilityQuerySchema = z.object({
  from: LocalDateSchema, days: z.coerce.number().int().min(1).max(14).default(7),
}).strict();
export const AvailabilityResponseSchema = z.object({
  ...ServerTimeShape,
  days: z.array(z.object({ date: LocalDateSchema, slots: z.array(SlotDtoSchema) })),
});
export const SeriesRequestShape = {
  weekdays: z.array(z.number().int().min(1).max(7)).min(1).max(7)
    .refine((days) => new Set(days).size === days.length, "Dni nie mogą się powtarzać."),
  timeFrom: LocalTimeSchema, slots: z.number().int().positive(),
  dateFrom: LocalDateSchema, dateTo: LocalDateSchema,
};
export const SeriesPreviewRequestSchema = z.object(SeriesRequestShape).strict();
export const SeriesPreviewResponseSchema = z.object({
  ...ServerTimeShape, occurrences: z.array(SlotDtoSchema),
  freeCount: z.number().int().nonnegative(), totalAmount: AmountSchema,
});

export type FacilityType = z.infer<typeof FacilityTypeSchema>;
export type SlotState = z.infer<typeof SlotStateSchema>;
export type SlotDto = z.infer<typeof SlotDtoSchema>;
export type FacilitiesQuery = z.infer<typeof FacilitiesQuerySchema>;
export type FacilityCard = z.infer<typeof FacilityCardSchema>;
export type FacilitiesResponse = z.infer<typeof FacilitiesResponseSchema>;
export type FacilityDetail = z.infer<typeof FacilityDetailSchema>;
export type FacilityDetailResponse = z.infer<typeof FacilityDetailResponseSchema>;
export type AvailabilityQuery = z.infer<typeof AvailabilityQuerySchema>;
export type AvailabilityResponse = z.infer<typeof AvailabilityResponseSchema>;
export type SeriesPreviewRequest = z.infer<typeof SeriesPreviewRequestSchema>;
export type SeriesPreviewResponse = z.infer<typeof SeriesPreviewResponseSchema>;
