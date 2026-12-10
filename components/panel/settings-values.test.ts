import { describe, expect, it } from "vitest";
import {
  conflictMessage,
  draftToSetting,
  plnToGrosze,
  settingToDraft,
  validateDraft,
  type SettingsDraft,
} from "./settings-values";

describe("setting values at the HTTP boundary", () => {
  it("round-trips every setting type without changing values", () => {
    const cases = [
      {
        type: "weekly_schedule",
        value: [{ days: [1, 3], from: "15:00", to: "24:00" }],
      },
      {
        type: "price_table",
        value: [
          { days: [6, 7], from: "08:00", to: "22:00", price_per_hour: 12050 },
        ],
      },
      {
        type: "date_blocks",
        value: [
          {
            id: "stable-id",
            from: "2026-12-19T09:00",
            to: "2026-12-19T14:00",
            note_public: "Dzień otwarty",
            note_internal: "Notatka",
          },
        ],
      },
      { type: "date_list", value: ["2026-12-24", "2026-12-25"] },
      { type: "duration", value: 15 },
      { type: "number", value: 4 },
    ] as const;
    for (const item of cases) {
      const draft = settingToDraft(item);
      expect(draftToSetting(draft)).toEqual(item.value);
      expect(validateDraft(draft)).toEqual({});
    }
  });

  it("rejects fractional, malformed and out-of-range PIN lengths", () => {
    for (const value of ["", "3", "9", "4.5", "1e1", "NaN"]) {
      expect(validateDraft({ kind: "number", value }, { min: 4, max: 8 })).toHaveProperty("value");
    }
    for (const value of ["4", "6", "8"]) expect(validateDraft({ kind: "number", value }, { min: 4, max: 8 })).toEqual({});
  });
  it("shows grosze as zł and parses Polish decimals precisely", () => {
    expect(
      settingToDraft({
        type: "price_table",
        value: [
          { days: [1], from: "08:00", to: "22:00", price_per_hour: 12345 },
        ],
      }),
    ).toMatchObject({ rows: [{ price: "123.45" }] });
    expect(plnToGrosze(" 120,50 ")).toBe(12050);
    expect(plnToGrosze("0,29")).toBe(29);
    expect(plnToGrosze("1.1")).toBe(110);
    for (const value of [
      "",
      "-1",
      "12.345",
      "1e3",
      "NaN",
      "0x10",
      "9007199254740991",
    ])
      expect(() => plnToGrosze(value)).toThrow();
  });

  it("leaves new block ids for the server and preserves Warsaw wall time in summer", () => {
    const draft: SettingsDraft = {
      kind: "date_blocks",
      rows: [
        {
          id: "",
          from: "2027-07-10T09:00",
          to: "2027-07-10T14:00",
          note_public: "Dzień otwarty",
        },
      ],
    };
    expect(draftToSetting(draft)).toEqual([
      {
        from: "2027-07-10T09:00",
        to: "2027-07-10T14:00",
        note_public: "Dzień otwarty",
      },
    ]);
  });

  it("maps invalid form values to field paths and checks duration limits", () => {
    expect(
      validateDraft({
        kind: "price_table",
        rows: [{ days: [], from: "15:00", to: "14:00", price: "1,234" }],
      }),
    ).toHaveProperty("0.days");
    const errors = validateDraft({
      kind: "price_table",
      rows: [{ days: [1], from: "15:00", to: "14:00", price: "1,234" }],
    });
    expect(Object.keys(errors)).toEqual(["0.to", "0.price_per_hour"]);
    expect(validateDraft({ kind: "duration", minutes: "1e2" })).toHaveProperty(
      "value",
    );
    expect(
      validateDraft({ kind: "duration", minutes: "4" }, { min: 5 }),
    ).toHaveProperty("value");
    expect(
      validateDraft({ kind: "duration", minutes: "61" }, { max: 60 }),
    ).toHaveProperty("value");
    expect(
      validateDraft({ kind: "date_list", rows: ["2026-02-30"] }),
    ).toHaveProperty("0");
    expect(
      validateDraft({ kind: "date_list", rows: ["2026-12-24", "2026-12-24"] }),
    ).toHaveProperty("value");
    expect(
      validateDraft({
        kind: "date_blocks",
        rows: [{ from: "2026-12-19T09:00Z", to: "2026-12-19T14:00" }],
      }),
    ).toHaveProperty("0.from");
  });

  it.each([
    [1, "1 rezerwacja dostała"],
    [2, "2 rezerwacje dostały"],
    [4, "4 rezerwacje dostały"],
    [5, "5 rezerwacji dostało"],
    [12, "12 rezerwacji dostało"],
    [14, "14 rezerwacji dostało"],
    [22, "22 rezerwacje dostały"],
    [101, "101 rezerwacji dostało"],
  ])("uses Polish plurals for %i conflicts", (count, text) => {
    expect(conflictMessage(count as number)).toBe(`${text} propozycję zmiany`);
  });
});
