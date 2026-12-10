/** Public portal contracts. Dates are UTC ISO strings; monetary API fields use grosze. */
import type { ErrorCode } from "@/src/contracts/errors";
import type { Facility, School, Slot as MockSlot } from "../mock/types";

export type { Discipline, Facility, FacilityType, School, SlotState } from "../mock/types";

/** price remains a PLN display projection for the shared mockup components. */
export interface Slot extends MockSlot {
  readonly priceGrosze: number;
}

export interface DayAvailability {
  readonly date: string;
  readonly slots: readonly Slot[];
}

export interface Listing {
  readonly slug: string;
  readonly facilityId: string;
  readonly title: string;
  readonly facility: Facility;
  readonly school: School;
  readonly typeLabel: string;
  readonly priceFromGrosze: number;
  readonly nextFree: readonly Slot[];
}

/** Same filter names as the public API, with camelCase for TypeScript callers. */
export interface SearchFilters {
  readonly query?: string;
  readonly dateFrom?: string;
  readonly timeFrom?: string;
  readonly priceMax?: number;
  readonly distanceKm?: number;
  readonly type?: string;
  readonly discipline?: string;
  readonly amenities?: readonly string[];
  readonly sort?: "nearest_free" | "cheapest" | "earliest";
  readonly page?: number;
}

export interface SearchResult {
  readonly listings: readonly Listing[];
  readonly total: number;
}

export interface Quote {
  readonly slug: string;
  readonly start: string;
  readonly end: string;
  readonly slots: number;
  readonly priceGrosze: number;
}

export interface CreateReservationInput {
  readonly slug: string;
  readonly start: string;
  readonly slots: number;
  readonly email: string;
  readonly consent: boolean;
}

export type ReservationStatus = import("../mock/types").ReservationStatus;

export interface Reservation extends Quote {
  readonly id: string;
  readonly token: string;
  readonly facilityId: string;
  readonly status: ReservationStatus;
  readonly email: string;
  readonly holdExpiresAt: string;
  readonly pin: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly entryPath: readonly string[];
  readonly paymentStatus: "pending" | "paid" | "failed" | "expired" | "refunded";
}

/** Podzbiór kodów z src/contracts/errors.ts: portal i API mówią tym samym językiem. */
export type PortalErrorCode = Extract<
  ErrorCode,
  | "not_found" | "slot_taken" | "invalid_email" | "consent_required"
  | "too_many_slots" | "not_aligned" | "school_time" | "maintenance" | "outside_operator_hours"
  | "too_soon" | "hold_expired" | "wrong_status"
>;

export interface PortalError {
  readonly error: PortalErrorCode;
  readonly message: string;
  readonly details: Readonly<Record<string, string>>;
}

export type Result<T> = T | PortalError;
