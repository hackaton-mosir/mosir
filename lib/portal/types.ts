/** Portal dates are UTC ISO strings; amounts remain integer grosze. */
import type { Facility, School } from "../mock/types";
import type { ManageView } from "@/src/contracts/api/reservations";
import type { SeriesPreviewRequest, SlotState as ApiSlotState } from "@/src/contracts/api/facilities";
export type { Discipline, Facility, FacilityType, School } from "../mock/types";
/** `past` is accepted only by the shared design mockups. Live data uses too_soon. */
export type SlotState = ApiSlotState | "past";
export interface Slot {
  readonly id: string; readonly start: string; readonly end: string;
  readonly state: SlotState; readonly priceGrosze: number; readonly price: number; readonly note?: string;
}
export interface DayAvailability { readonly date: string; readonly slots: readonly Slot[] }
export interface Listing {
  readonly slug: string; readonly facilityId: string; readonly title: string;
  readonly facility: Facility; readonly school: School; readonly typeLabel: string;
  readonly priceFromGrosze: number; readonly nextFree: readonly Slot[];
  readonly bookingTypes: readonly ("single" | "recurring")[];
  readonly today: string; readonly description: string;
  readonly cancelUntilHours: number; readonly holdMinutes: number;
  readonly accessBeforeMinutes: number; readonly accessAfterMinutes: number;
}
export interface SearchFilters {
  readonly query?: string; readonly dateFrom?: string; readonly timeFrom?: string;
  readonly priceMax?: number; readonly distanceKm?: number; readonly type?: string;
  readonly discipline?: string; readonly amenities?: readonly string[];
  readonly sort?: "nearest_free" | "cheapest" | "earliest"; readonly page?: number;
}
export interface SearchResult { readonly listings: readonly Listing[]; readonly total: number; readonly today: string; /** Minuty od północy (Europe/Warsaw) wg zegara biznesowego. */ readonly nowMinutes: number }
export interface Quote {
  readonly slug: string; readonly start: string; readonly end: string;
  readonly slots: number; readonly priceGrosze: number;
}
export interface CreateReservationInput {
  readonly slug: string; readonly start: string; readonly slots: number;
  readonly email: string; readonly consent: boolean; readonly idempotencyKey: string;
  readonly series?: SeriesPreviewRequest & { readonly expectedStarts: string[] };
}
export type ReservationStatus = ManageView["reservation"]["status"];
export interface Reservation extends Quote {
  readonly id: string; readonly token: string; readonly facilityId: string;
  readonly status: ReservationStatus; readonly email: string; readonly holdExpiresAt: string;
  readonly pin: string; readonly validFrom: string; readonly validTo: string;
  readonly entryPath: readonly string[]; readonly paymentStatus: ManageView["payment"]["status"];
  readonly serverNow: string; readonly type: "single" | "recurring";
  readonly occurrences: ManageView["occurrences"]; readonly windows: NonNullable<ManageView["ticket"]>["windows"];
  readonly actions: ManageView["actions"]; readonly expiredReason?: "no_payment" | "school_block";
  readonly refundedAmount: number; readonly anonymised?: boolean;
}
export type PortalErrorCode = import("@/src/contracts/errors").ErrorCode | "consent_required";
export interface PortalError {
  readonly error: PortalErrorCode; readonly message: string;
  readonly details: Readonly<Record<string, string>>;
}
export type Result<T> = T | PortalError;
