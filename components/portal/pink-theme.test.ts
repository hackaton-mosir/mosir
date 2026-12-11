// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createElement, type ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { BottomNav } from "./bottom-nav/BottomNav";
import { SiteHeader } from "./site-header/SiteHeader";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("next/link", () => ({
  default: ({
    onNavigate,
    ...props
  }: ComponentProps<"a"> & { onNavigate?: () => void }) =>
    createElement("a", {
      ...props,
      onClick: (event) => {
        event.preventDefault();
        onNavigate?.();
      },
    }),
}));

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  document.documentElement.classList.remove("pink-theme", "show-dancing-dog");
});

it("toggles the pink theme after every 19 Explore clicks across both navigation bars", () => {
  vi.useFakeTimers();
  render(createElement(SiteHeader));
  render(createElement(BottomNav));
  const desktopNav = screen.getByRole("navigation", { name: "Nawigacja główna (desktop)" });
  const mobileNav = screen.getByRole("navigation", { name: "Nawigacja główna" });
  const desktopExplore = within(desktopNav).getByRole("link", { name: "Odkrywaj" });
  const mobileExplore = within(mobileNav).getByRole("link", { name: "Odkrywaj" });
  const root = document.documentElement;

  for (let click = 0; click < 18; click += 1) {
    fireEvent.click(desktopExplore);
  }
  fireEvent.click(within(mobileNav).getByRole("link", { name: "Szukaj" }));
  expect(root.classList.contains("pink-theme")).toBe(false);
  expect(root.classList.contains("show-dancing-dog")).toBe(false);

  fireEvent.click(mobileExplore);
  expect(root.classList.contains("pink-theme")).toBe(true);
  expect(root.classList.contains("show-dancing-dog")).toBe(true);

  vi.advanceTimersByTime(3000);
  expect(root.classList.contains("show-dancing-dog")).toBe(false);
  expect(root.classList.contains("pink-theme")).toBe(true);

  for (let click = 0; click < 18; click += 1) {
    fireEvent.click(mobileExplore);
  }
  expect(root.classList.contains("pink-theme")).toBe(true);

  fireEvent.click(desktopExplore);
  expect(root.classList.contains("pink-theme")).toBe(false);
  expect(root.classList.contains("show-dancing-dog")).toBe(false);
});
