import { describe, expect, it } from "vitest";

import { getBooking } from "./booking";
import { warsaw } from "./clock";
import { S1_RESERVATION } from "./reservations";

describe("wybór rezerwacji z adresu makiety", () => {
  it("przelicza sąsiednie sloty i dostosowuje okno PIN", () => {
    const booking = getBooking("orlik-husarska", warsaw("2026-12-16", "20:00"), "2");
    expect(booking.price).toBe(240);
    expect(booking.end).toBe(warsaw("2026-12-16", "22:00"));
    expect(booking.validTo).toBe(warsaw("2026-12-16", "22:05"));
  });

  it("odrzuca próbę zaznaczenia zajętego slotu razem z wolnym", () => {
    expect(getBooking("orlik-husarska", warsaw("2026-12-15", "19:00"), "2")).toBe(S1_RESERVATION);
  });
});
