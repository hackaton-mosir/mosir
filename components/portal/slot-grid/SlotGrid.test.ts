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
