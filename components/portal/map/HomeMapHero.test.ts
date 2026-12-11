// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { HomeMapHero, type HomeMapHeroProps } from "./HomeMapHero";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows an interactive map on the landing page before opening full screen", () => {
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("matchMedia", () => ({ matches: true }));

  const props: HomeMapHeroProps = {
    listings: [],
    filterLinks: [],
    listHref: "/szukaj",
    summary: "Wszystkie obiekty",
    children: createElement("h1", { id: "start-heading" }, "Czego szukasz?"),
  };
  render(createElement(HomeMapHero, props));

  const map = screen.getByRole("region", { name: "Mapa obiektów sportowych w Lublinie" });
  expect(map.closest("[data-static]")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Otwórz mapę na pełnym ekranie" }));
  expect(screen.getByRole("dialog").contains(map)).toBe(true);
});
