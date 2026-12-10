// @vitest-environment jsdom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

// The only boundary: Next's router state. Everything else is the real mock engine.
let search = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));

import { useBooking } from "./use-booking";

const useWith = (query: string) => {
  search = query;
  return renderHook(useBooking).result.current;
};

afterEach(() => {
  cleanup();
  search = "";
});

const S1_START = "2026-12-15T18:00:00.000Z"; // 19:00 Warsaw, free at Orlik Husarska for 120 zł
const SERIES = "seria=1&od=2026-12-15&do=2026-12-31&dni=wt,czw&godzina=18:00";

describe("useBooking: single reservation", () => {
  it("falls back to the S1 scenario reservation when the URL names no booking", () => {
    const { booking, occurrences, deadline } = useWith("");
    expect(booking).toMatchObject({ token: "k7Q2-4821", facilityId: "orlik-husarska", price: 120, start: S1_START });
    expect(occurrences).toEqual([]);
    expect(deadline).toBeUndefined();
  });

  it("builds the booking for the facility and start in the URL", () => {
    const { booking } = useWith(`obiekt=orlik-husarska&start=${S1_START}`);
    expect(booking).toMatchObject({
      facilityId: "orlik-husarska",
      start: S1_START,
      end: "2026-12-15T19:00:00.000Z",
      price: 120,
    });
  });

  it("falls back to S1 for a start that is not on offer", () => {
    const { booking } = useWith("obiekt=orlik-husarska&start=2030-01-01T10:00:00.000Z");
    expect(booking).toMatchObject({ token: "k7Q2-4821", start: S1_START });
  });
});

describe("useBooking: payment deadline", () => {
  it("reads the hold expiry timestamp", () => {
    expect(useWith("wygasa=1790000000000").deadline).toBe(1790000000000);
  });

  it.each(["", "abc", "0", "-5", "1.5", "9007199254740993"])("ignores the invalid expiry %j", (value) => {
    expect(useWith(`wygasa=${value}`).deadline).toBeUndefined();
  });
});

describe("useBooking: series", () => {
  it("lists only the free occurrences, skipping the school event on 17.12", () => {
    const { occurrences } = useWith(SERIES);
    expect(occurrences.map((o) => o.start)).toEqual([
      "2026-12-15T17:00:00.000Z", // wt 15.12 18:00 Warsaw
      "2026-12-22T17:00:00.000Z",
      "2026-12-24T17:00:00.000Z",
      "2026-12-29T17:00:00.000Z",
      "2026-12-31T17:00:00.000Z",
    ]);
  });

  it("books the series from its first free occurrence for the total of all free ones", () => {
    const { booking } = useWith(SERIES);
    expect(booking).toMatchObject({
      token: "s4W1-7316",
      pin: "7316",
      facilityId: "sala-husarska",
      start: "2026-12-15T17:00:00.000Z",
      end: "2026-12-15T18:30:00.000Z",
      price: 650, // 5 free × 130 zł
      validFrom: "2026-12-15T16:50:00.000Z", // 10 minutes before the first start
      validTo: "2026-12-15T18:35:00.000Z", // 5 minutes after the first end
    });
  });

  it("falls back to the single booking when the series range is outside the offer", () => {
    const { booking, occurrences } = useWith("seria=1&od=2025-01-01&do=2025-02-01&dni=wt&godzina=18:00");
    expect(occurrences).toEqual([]);
    expect(booking.token).toBe("k7Q2-4821");
  });

  it("is not a series unless the seria flag is present", () => {
    expect(useWith("od=2026-12-15&do=2026-12-31&dni=wt,czw&godzina=18:00").occurrences).toEqual([]);
  });
});

describe("useBooking: forward", () => {
  it("carries the whole query string onto the next screen", () => {
    const { forward } = useWith(`obiekt=orlik-husarska&start=${S1_START}`);
    expect(forward("/makieta/platnosc")).toBe(`/makieta/platnosc?obiekt=orlik-husarska&start=${encodeURIComponent(S1_START)}`);
  });

  it("leaves the link untouched when there is no query", () => {
    expect(useWith("").forward("/makieta/platnosc")).toBe("/makieta/platnosc");
  });
});
