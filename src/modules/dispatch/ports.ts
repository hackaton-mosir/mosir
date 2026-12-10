import type { DbExecutor } from "@/src/core/db";
import type { DispatchOverview } from "@/src/contracts/api/dispatch";

export type ScheduleProvider = (db: DbExecutor, facilityId: string, from: Date, to: Date) => Promise<{ start: Date; end: Date }[]>;
export type ReservationFacilityProvider = (db: DbExecutor, reservationId: string) => Promise<string | null>;
export type CurrentAndNext = Pick<DispatchOverview["facilities"][number], "current" | "next">;
export type CurrentAndNextProvider = (db: DbExecutor, facilityId: string, now: Date) => Promise<CurrentAndNext>;
export type ServiceAccessPointsProvider = (db: DbExecutor, facilityId: string) => Promise<DispatchOverview["facilities"][number]["accessPoints"]>;

// Composition supplies booking queries; dispatch never reads booking tables directly.
export const providers: {
  schedule: ScheduleProvider;
  reservationFacility: ReservationFacilityProvider;
  currentAndNext: CurrentAndNextProvider;
  serviceAccessPoints: ServiceAccessPointsProvider;
} = {
  schedule: async () => [],
  reservationFacility: async () => null,
  currentAndNext: async () => ({}),
  serviceAccessPoints: async () => [],
};
export function setScheduleProvider(fn: ScheduleProvider): void { providers.schedule = fn; }
export function setReservationFacilityProvider(fn: ReservationFacilityProvider): void { providers.reservationFacility = fn; }
export function setCurrentAndNextProvider(fn: CurrentAndNextProvider): void { providers.currentAndNext = fn; }
export function setServiceAccessPointsProvider(fn: ServiceAccessPointsProvider): void { providers.serviceAccessPoints = fn; }
