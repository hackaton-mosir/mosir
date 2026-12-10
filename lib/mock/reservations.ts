import { warsaw } from "./clock";
import type { Reservation } from "./types";

const ENTRY_PATH = [
  "Brama od ul. Husarskiej — wpisz PIN na klawiaturze",
  "Zaplecze — drzwi z klawiaturą, ten sam PIN",
  "Szatnia nr 2 i wyjście na boisko",
] as const;

/** S1 — opłacona rezerwacja Orlika Husarska. */
export const S1_RESERVATION: Reservation = {
  id: "res-s1",
  token: "k7Q2-4821",
  facilityId: "orlik-husarska",
  status: "confirmed",
  email: "ania.kowalska@example.com",
  start: warsaw("2026-12-15", "19:00"),
  end: warsaw("2026-12-15", "20:00"),
  price: 120,
  pin: "4821",
  validFrom: warsaw("2026-12-15", "18:50"),
  validTo: warsaw("2026-12-15", "20:05"),
  entryPath: ENTRY_PATH,
};

export const HELD_RESERVATION: Reservation = { ...S1_RESERVATION, status: "held", pin: "" };

export const EXPIRED_RESERVATION: Reservation = { ...S1_RESERVATION, status: "expired", pin: "" };

/** S3 — sala, sobota 10:00–11:30, konflikt z dniem otwartym. */
export const S3_RESERVATION: Reservation = {
  id: "res-s3",
  token: "m3P9-1177",
  facilityId: "sala-husarska",
  status: "conflicted",
  email: "ania.kowalska@example.com",
  start: warsaw("2026-12-19", "10:00"),
  end: warsaw("2026-12-19", "11:30"),
  price: 130,
  pin: "",
  validFrom: warsaw("2026-12-19", "09:50"),
  validTo: warsaw("2026-12-19", "11:35"),
  entryPath: ENTRY_PATH,
};

export const S3_CONFLICT = {
  title: "Dzień otwarty szkoły",
  window: "9:00–14:00",
  message:
    "W sobotę 19.12 szkoła organizuje Dzień otwarty (9:00–14:00). Sala jest wtedy potrzebna szkole — przepraszamy.",
} as const;

export const S3_ALTERNATIVES = [
  { start: warsaw("2026-12-19", "14:30"), end: warsaw("2026-12-19", "16:00"), price: 130 },
  { start: warsaw("2026-12-20", "10:00"), end: warsaw("2026-12-20", "11:30"), price: 130 },
  { start: warsaw("2026-12-26", "10:00"), end: warsaw("2026-12-26", "11:30"), price: 130 },
] as const;

export const SERIES_RESERVATION = {
  token: "s4W1-7316",
  pin: "7316",
  facilityId: "sala-husarska",
} as const;

export const HOLD_SECONDS_LEFT = 12 * 60 + 34;
export const HOLD_SECONDS_TOTAL = 15 * 60;
