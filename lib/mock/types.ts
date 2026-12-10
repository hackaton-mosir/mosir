export type FacilityType = "orlik" | "sala" | "basen";

export type Discipline =
  | "piłka nożna"
  | "koszykówka"
  | "siatkówka"
  | "badminton"
  | "pływanie"
  | "tenis stołowy";

export interface School {
  readonly id: string;
  readonly name: string;
  readonly district: string;
}

export interface Facility {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly type: FacilityType;
  readonly schoolId: string;
  readonly address: string;
  readonly district: string;
  readonly distanceKm: number;
  readonly slotMinutes: number;
  readonly maxSlots: number;
  readonly priceFrom: number;
  readonly disciplines: readonly Discipline[];
  readonly amenities: readonly string[];
  /** Odcień placeholdera zdjęcia (0–360) */
  readonly photoHue: number;
  readonly notice?: string;
  readonly mapPin: { readonly x: number; readonly y: number };
  /** WGS84 position for the live map. */
  readonly coords: { readonly lat: number; readonly lng: number };
  /** Długość PIN-u do zamków obiektu (4–8 cyfr). Ustawia operator obiektu. */
  readonly pinLength: number;
}

/**
 * free – do kupienia; taken – inna rezerwacja; school – czas szkoły;
 * maintenance – przerwa operatora (opis w `note`); closed – obiekt nieczynny;
 * too_soon – start minął albo jest bliżej niż wymagane wyprzedzenie rezerwacji.
 */
export type SlotState = "free" | "taken" | "school" | "maintenance" | "closed" | "too_soon";

export interface Slot {
  readonly id: string;
  readonly start: string;
  readonly end: string;
  readonly state: SlotState;
  readonly price: number;
  /** Publiczny opis blokady, np. „wymiana siatek”, „jasełka”. */
  readonly note?: string;
}

export interface DayAvailability {
  readonly date: string; // YYYY-MM-DD
  readonly slots: readonly Slot[];
}

export type OccurrenceState = "free" | "school" | "taken";

export interface SeriesOccurrence {
  readonly start: string;
  readonly end: string;
  readonly state: OccurrenceState;
  readonly price: number;
  readonly reason?: string;
}

export type ReservationStatus = "held" | "confirmed" | "expired" | "conflicted" | "cancelled";

export interface Reservation {
  readonly id: string;
  readonly token: string;
  readonly facilityId: string;
  readonly status: ReservationStatus;
  readonly email: string;
  readonly start: string;
  readonly end: string;
  readonly price: number;
  readonly pin: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly entryPath: readonly string[];
}

export type LockState = "locked" | "unlocked";

export interface Lock {
  readonly id: string;
  readonly name: string;
  readonly facilityId: string;
  readonly online: boolean;
  readonly state: LockState;
  readonly codes: readonly { readonly pin: string; readonly from: string; readonly to: string; readonly label: string }[];
}

export type EventSeverity = "info" | "success" | "warning" | "error";

export interface EngineEvent {
  readonly id: string;
  readonly at: string;
  readonly severity: EventSeverity;
  readonly text: string;
}
