import { describe, expect, it } from "vitest";
import { CALENDAR_COLORS, calendarVars, TONE_CLASS } from "./colors";

const TONES = ["open", "after_lessons", "partial", "school", "maintenance", "closed"] as const;
const FIELDS = ["bg", "fg", "dot", "text"] as const;

describe("calendarVars", () => {
  const vars = calendarVars() as Record<string, string>;

  it("exposes four CSS variables for each of the six day tones", () => {
    for (const tone of TONES) {
      for (const field of FIELDS) {
        expect(vars[`--cal-${tone}-${field}`], `--cal-${tone}-${field}`).toBeTruthy();
      }
    }
  });

  it("exposes the lesson, open-column, booked and conflict variables", () => {
    expect(Object.keys(vars)).toEqual(expect.arrayContaining([
      "--cal-lessons-bg", "--cal-lessons-fg", "--cal-open-column", "--cal-booked", "--cal-conflict",
    ]));
  });

  it("emits exactly the variables it documents and nothing else", () => {
    expect(Object.keys(vars)).toHaveLength(TONES.length * FIELDS.length + 5);
  });

  it("copies palette values into the matching variables", () => {
    expect(vars["--cal-school-bg"]).toBe(CALENDAR_COLORS.tones.school.bg);
    expect(vars["--cal-conflict"]).toBe(CALENDAR_COLORS.conflict);
    expect(vars["--cal-lessons-fg"]).toBe(CALENDAR_COLORS.lessons.fg);
  });

  it("builds variables from a custom palette instead of the default one", () => {
    const tone = { bg: "red", fg: "white", dot: "pink", text: "maroon" };
    const custom = {
      tones: { open: tone, after_lessons: tone, partial: tone, school: tone, maintenance: tone, closed: tone },
      lessons: { bg: "gray", fg: "black" },
      openColumn: "cream",
      booked: "navy",
      conflict: "orange",
    };
    const result = calendarVars(custom) as Record<string, string>;
    expect(result["--cal-open-bg"]).toBe("red");
    expect(result["--cal-closed-text"]).toBe("maroon");
    expect(result["--cal-open-column"]).toBe("cream");
    expect(result["--cal-booked"]).toBe("navy");
    expect(result["--cal-conflict"]).toBe("orange");
  });
});

describe("TONE_CLASS", () => {
  const vars = calendarVars() as Record<string, string>;

  it("covers all six tones", () => {
    expect(Object.keys(TONE_CLASS).sort()).toEqual([...TONES].sort());
  });

  it("only references variables that calendarVars actually defines", () => {
    const used = Object.values(TONE_CLASS)
      .flatMap((classes) => Object.values(classes))
      .flatMap((value) => [...value.matchAll(/--cal-[\w-]+/g)].map((match) => match[0]));
    // cell = bg + fg, dot, text → 4 references per tone
    expect(used).toHaveLength(TONES.length * 4);
    for (const name of used) expect(vars, name).toHaveProperty([name]);
  });

  it("points each tone at its own variables", () => {
    for (const tone of TONES) {
      expect(TONE_CLASS[tone].cell).toContain(`--cal-${tone}-bg`);
      expect(TONE_CLASS[tone].cell).toContain(`--cal-${tone}-fg`);
      expect(TONE_CLASS[tone].dot).toContain(`--cal-${tone}-dot`);
      expect(TONE_CLASS[tone].text).toContain(`--cal-${tone}-text`);
    }
  });
});
