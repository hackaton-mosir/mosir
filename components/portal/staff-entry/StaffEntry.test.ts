// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it } from "vitest";
import { STAFF_LOGIN_HREF, StaffFooter, StaffLoginButton, StaffLoginPrompt } from "./StaffEntry";

afterEach(cleanup);

it("desktop button links staff to the panel login", () => {
  render(createElement(StaffLoginButton));
  const link = screen.getByRole("link", { name: /panel obsługi/i });
  expect(link.getAttribute("href")).toBe(STAFF_LOGIN_HREF);
  expect(link.textContent).toContain("Obsługa");
});

it("reservations prompt explains who it is for and links to the panel login", () => {
  render(createElement(StaffLoginPrompt));
  expect(screen.getByRole("heading", { name: "Pracujesz w szkole lub MOSiR?" })).toBeTruthy();
  const link = screen.getByRole("link", { name: "Zaloguj się do panelu obsługi" });
  expect(link.getAttribute("href")).toBe("/panel/logowanie");
});

it("home footer links to the panel login", () => {
  render(createElement(StaffFooter));
  const link = screen.getByRole("link", { name: /panel obsługi/i });
  expect(link.getAttribute("href")).toBe(STAFF_LOGIN_HREF);
});
