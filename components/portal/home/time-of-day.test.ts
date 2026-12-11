import { describe, expect, it } from "vitest";
import { nearbyHeading } from "./time-of-day";

const at = (h: number, m = 0) => nearbyHeading(h * 60 + m).title;

describe("nearbyHeading", () => {
  it("mówi o czasie po lekcjach rano", () => {
    expect(at(5)).toBe("Wolne dziś po lekcjach w pobliżu");
    expect(at(11, 59)).toBe("Wolne dziś po lekcjach w pobliżu");
  });
  it("mówi o popołudniu od 12:00", () => expect(at(12)).toBe("Wolne dziś po południu w pobliżu"));
  it("mówi o wieczorze od 16:00 do 20:59", () => {
    expect(at(16)).toBe("Wolne dziś wieczorem w pobliżu");
    expect(at(20, 59)).toBe("Wolne dziś wieczorem w pobliżu");
  });
  it("w nocy pokazuje najbliższe terminy (także po północy)", () => {
    expect(at(21)).toBe("Najbliższe wolne terminy w pobliżu");
    expect(at(0)).toBe("Najbliższe wolne terminy w pobliżu");
    expect(at(4, 59)).toBe("Najbliższe wolne terminy w pobliżu");
  });
});
