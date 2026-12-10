import { describe, expect, it } from "vitest";
import { warsaw } from "./clock";
import { findListings, readFilters, searchHref, SEARCH_DATES, type SearchFilters } from "./search";
import type { DayAvailability, Slot, SlotState } from "./types";

const TUE = "2026-12-15";
const SAT = "2026-12-19";
const SUN = "2026-12-20";

const slot = (date: string, time: string, price: number, state: SlotState = "free"): Slot => {
  const start = warsaw(date, time);
  return { id: start, start, end: warsaw(date, time), state, price };
};

/** Free slots on the given days, all at the same price. */
const freeDays = (price: number, ...days: Array<[string, ...string[]]>): readonly DayAvailability[] =>
  days.map(([date, ...times]) => ({ date, slots: times.map((time) => slot(date, time, price)) }));

const base: SearchFilters = {
  query: "", date: TUE, time: "00:00", price: "", distance: "", type: "", discipline: "", amenities: [],
};
const ids = (rows: ReturnType<typeof findListings>) => rows.map((row) => row.facilityId);

/** Every facility is free on Tuesday at 19:00 for 60 zł per slot. */
const everyoneFree = () => freeDays(60, [TUE, "19:00"]);

describe("readFilters", () => {
  const params = (query: string) => new URLSearchParams(query);

  it("falls back to this week's first day and 18:00 when the URL has no filters", () => {
    expect(readFilters(params(""))).toEqual({
      query: "", date: "2026-12-15", time: "18:00", price: "", distance: "", type: "", discipline: "", amenities: [],
    });
  });

  it("reads every Polish URL parameter", () => {
    const query = "q=orlik&data=2026-12-17&godzina=19:30&cena=100&km=2&typ=Sala&sport=siatk%C3%B3wka&udogodnienie=Szatnia&udogodnienie=Prysznice";
    expect(readFilters(params(query))).toEqual({
      query: "orlik", date: "2026-12-17", time: "19:30", price: "100", distance: "2",
      type: "Sala", discipline: "siatkówka", amenities: ["Szatnia", "Prysznice"],
    });
  });
});

describe("searchHref", () => {
  it("always keeps the date and time, and drops empty filters", () => {
    expect(searchHref("/szukaj", base)).toBe("/szukaj?data=2026-12-15&godzina=00%3A00");
  });

  it("repeats the amenity parameter once per amenity", () => {
    const href = searchHref("/szukaj", { ...base, amenities: ["Szatnia", "Prysznice"] });
    expect(new URL(href, "https://x.test").searchParams.getAll("udogodnienie")).toEqual(["Szatnia", "Prysznice"]);
  });

  it("round-trips through readFilters without losing a filter", () => {
    const filters: SearchFilters = {
      query: "kraśnicka", date: "2026-12-16", time: "20:00", price: "90", distance: "3",
      type: "Orlik", discipline: "koszykówka", amenities: ["Oświetlenie", "Kosz"],
    };
    const url = new URL(searchHref("/szukaj", filters), "https://x.test");
    expect(readFilters(url.searchParams)).toEqual(filters);
  });
});

describe("SEARCH_DATES", () => {
  it("lists the seven days from Tuesday 15.12, with the weekend at positions 4 and 5", () => {
    expect(SEARCH_DATES).toEqual(["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"]);
  });
});

describe("findListings", () => {
  it("returns every listing that has a free slot when no filter narrows the search", () => {
    expect(ids(findListings(base, "", everyoneFree))).toEqual([
      "orlik-husarska", "sala-husarska", "orlik-krasnicka", "sala-rury", "basen-rury",
    ]);
  });

  it("drops a listing with no free slot at all", () => {
    const availability = (id = "") => id === "basen-rury"
      ? [{ date: TUE, slots: [slot(TUE, "19:00", 60, "taken"), slot(TUE, "20:00", 60, "school")] }]
      : everyoneFree();
    expect(ids(findListings(base, "", availability))).not.toContain("basen-rury");
  });

  describe("text query", () => {
    it("matches the address ignoring case and Polish diacritics casing", () => {
      expect(ids(findListings({ ...base, query: "KRAŚNICKA" }, "", everyoneFree))).toEqual(["orlik-krasnicka"]);
    });

    it("matches the district, so one query finds every facility there", () => {
      expect(ids(findListings({ ...base, query: "rury" }, "", everyoneFree)).sort())
        .toEqual(["basen-rury", "orlik-krasnicka", "sala-rury"]);
    });

    it("matches the school name and ignores surrounding whitespace", () => {
      expect(ids(findListings({ ...base, query: "  szkoła podstawowa nr 31 " }, "", everyoneFree)))
        .toEqual(["orlik-husarska", "sala-husarska"]);
    });

    it("matches a discipline", () => {
      expect(ids(findListings({ ...base, query: "pływanie" }, "", everyoneFree))).toEqual(["basen-rury"]);
    });

    it("returns nothing for a query that matches no facility", () => {
      expect(findListings({ ...base, query: "lodowisko" }, "", everyoneFree)).toEqual([]);
    });
  });

  describe("facility filters", () => {
    it("keeps facilities within the distance, boundary included", () => {
      expect(ids(findListings({ ...base, distance: "1" }, "", everyoneFree))).toEqual(["orlik-husarska", "sala-husarska"]);
      expect(ids(findListings({ ...base, distance: "1.2" }, "", everyoneFree))).toEqual(["orlik-husarska", "sala-husarska", "orlik-krasnicka"]);
    });

    it("filters by facility type", () => {
      expect(ids(findListings({ ...base, type: "Basen" }, "", everyoneFree))).toEqual(["basen-rury"]);
      expect(ids(findListings({ ...base, type: "Sala" }, "", everyoneFree))).toEqual(["sala-husarska", "sala-rury"]);
    });

    it("filters by discipline", () => {
      expect(ids(findListings({ ...base, discipline: "koszykówka" }, "", everyoneFree)))
        .toEqual(["sala-husarska", "orlik-krasnicka", "sala-rury"]);
    });

    it("requires every selected amenity, not just one", () => {
      expect(ids(findListings({ ...base, amenities: ["Prysznice"] }, "", everyoneFree)).sort()).toEqual(["basen-rury", "sala-husarska"]);
      expect(ids(findListings({ ...base, amenities: ["Prysznice", "Szatnia"] }, "", everyoneFree))).toEqual(["sala-husarska"]);
    });
  });

  describe("slot filters", () => {
    it("ignores slots that start before the requested time", () => {
      const availability = () => freeDays(60, [TUE, "18:00"]);
      expect(findListings({ ...base, time: "19:00" }, "", availability)).toEqual([]);
      expect(findListings({ ...base, time: "18:00" }, "", availability)).toHaveLength(5);
    });

    it("compares the price per hour, so a 90-minute slot costs two thirds of its sticker price", () => {
      // 100 zł per slot: 100 zł/h on 60-minute facilities, 66.67 zł/h on the 90-minute hall.
      const availability = () => freeDays(100, [TUE, "19:00"]);
      expect(ids(findListings({ ...base, price: "70" }, "", availability))).toEqual(["sala-husarska"]);
      expect(ids(findListings({ ...base, price: "100" }, "", availability))).toHaveLength(5);
    });

    it("lists only slots within the price cap as next free", () => {
      const availability = () => [{ date: TUE, slots: [slot(TUE, "20:00", 100), slot(TUE, "21:00", 40)] }];
      const [row] = findListings({ ...base, type: "Basen", price: "45" }, "", availability);
      expect(row.nextFree).toEqual([warsaw(TUE, "21:00")]);
    });

    it("looks at the requested day and every later day", () => {
      const availability = () => freeDays(60, [TUE, "19:00"], ["2026-12-17", "19:00"]);
      const [row] = findListings({ ...base, type: "Basen", date: "2026-12-16" }, "", availability);
      expect(row.nextFree).toEqual([warsaw("2026-12-17", "19:00")]);
    });

    it("limits the weekend choice to Saturday and Sunday only", () => {
      const availability = () => freeDays(60, [TUE, "19:00"], ["2026-12-18", "19:00"], [SAT, "10:00"], [SUN, "11:00"], ["2026-12-21", "19:00"]);
      const [row] = findListings({ ...base, type: "Basen", date: "weekend" }, "", availability);
      expect(row.nextFree).toEqual([warsaw(SAT, "10:00"), warsaw(SUN, "11:00")]);
    });

    it("shows at most the three earliest free slots", () => {
      const availability = () => freeDays(60, [TUE, "17:00", "18:00", "19:00", "20:00", "21:00"]);
      const [row] = findListings({ ...base, type: "Basen" }, "", availability);
      expect(row.nextFree).toEqual([warsaw(TUE, "17:00"), warsaw(TUE, "18:00"), warsaw(TUE, "19:00")]);
    });

    it("keeps the listing title and replaces the canned nextFree with live availability", () => {
      const [row] = findListings({ ...base, type: "Basen" }, "", () => freeDays(60, [TUE, "22:00"]));
      expect(row).toMatchObject({ facilityId: "basen-rury", title: "Basen IX LO — tor 25 m" });
      expect(row.nextFree).toEqual([warsaw(TUE, "22:00")]);
    });
  });

  describe("ordering", () => {
    // Per slot: orlik-husarska 100 (but 40 at 21:00), sala-husarska 120 (=80/h), orlik-krasnicka 50, sala-rury 90, basen-rury 70.
    const first: Record<string, string> = {
      "orlik-husarska": "20:00", "sala-husarska": "19:00", "orlik-krasnicka": "21:00", "sala-rury": "18:00", "basen-rury": "22:00",
    };
    const price: Record<string, number> = {
      "orlik-husarska": 100, "sala-husarska": 120, "orlik-krasnicka": 50, "sala-rury": 90, "basen-rury": 70,
    };
    const availability = (id = "") => [{ date: TUE, slots: [slot(TUE, first[id], price[id])] }];

    it("sorts by distance by default", () => {
      expect(ids(findListings(base, "", availability))).toEqual([
        "orlik-husarska", "sala-husarska", "orlik-krasnicka", "sala-rury", "basen-rury",
      ]);
    });

    it("sorts by lowest hourly price for najtaniej", () => {
      expect(ids(findListings(base, "najtaniej", availability))).toEqual([
        "orlik-krasnicka", "basen-rury", "sala-husarska", "sala-rury", "orlik-husarska",
      ]);
    });

    it("prices a listing by its cheapest free slot", () => {
      const withBargain = (id = "") => id === "orlik-husarska"
        ? [{ date: TUE, slots: [slot(TUE, "20:00", 100), slot(TUE, "21:00", 40)] }]
        : availability(id);
      expect(ids(findListings(base, "najtaniej", withBargain))[0]).toBe("orlik-husarska");
    });

    it("sorts by the earliest free slot for najwczesniej", () => {
      expect(ids(findListings(base, "najwczesniej", availability))).toEqual([
        "sala-rury", "sala-husarska", "orlik-husarska", "orlik-krasnicka", "basen-rury",
      ]);
    });
  });

  it("works against the built-in week of mock availability (S1 evening slot at Orlik Husarska)", () => {
    const rows = findListings({ ...base, date: TUE, time: "18:00" }, "");
    expect(ids(rows)).toContain("orlik-husarska");
    expect(rows.find((row) => row.facilityId === "orlik-husarska")?.nextFree[0]).toBe(warsaw(TUE, "19:00"));
  });
});
