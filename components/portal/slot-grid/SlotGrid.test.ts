import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SlotGrid } from "./SlotGrid";

describe("public block reasons", () => {
  it.each(["maintenance", "school"] as const)("shows the public note for %s", (state) => {
    const html = renderToStaticMarkup(createElement(SlotGrid, {
      slots: [{ id: "slot", start: "2026-12-19T09:00:00Z", end: "2026-12-19T10:00:00Z", state, price: 0, note: "Wymiana siatek" }],
      selected: [], onToggle: () => {},
    }));
    expect(html).toContain("Wymiana siatek");
    expect(html).toContain('aria-label="10:00 — ');
    expect(html).not.toContain("<button");
  });
});

describe("nearby probe on blocked slots", () => {
  const blocked = (state: "taken" | "too_soon") => ({ id: "slot", start: "2026-12-15T17:00:00Z", end: "2026-12-15T18:00:00Z", state, price: 0 });
  it("turns a taken slot into a button that asks for nearby facilities", () => {
    const html = renderToStaticMarkup(createElement(SlotGrid, {
      slots: [blocked("taken")], selected: [], onToggle: () => {}, onBlockedSelect: () => {}, probed: "slot",
    }));
    expect(html).toContain("<button");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain("pokaż wolne obiekty w pobliżu");
  });
  it("keeps too-soon slots inert, because nearby facilities are too soon as well", () => {
    const html = renderToStaticMarkup(createElement(SlotGrid, {
      slots: [blocked("too_soon")], selected: [], onToggle: () => {}, onBlockedSelect: () => {},
    }));
    expect(html).not.toContain("<button");
  });
});
