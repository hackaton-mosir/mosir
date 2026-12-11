// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it } from "vitest";
import { STAFF_LOGIN_HREF, StaffLoginButton, StaffLoginIconLink } from "./StaffEntry";

afterEach(cleanup);

it("desktop button links staff to the panel login", () => {
  render(createElement(StaffLoginButton));
  const link = screen.getByRole("link", { name: /panel obsługi/i });
  expect(link.getAttribute("href")).toBe(STAFF_LOGIN_HREF);
  expect(link.textContent).toContain("Obsługa");
});

it("phone icon link has an accessible name and the same target", () => {
  render(createElement(StaffLoginIconLink));
  const link = screen.getByRole("link", { name: /panel obsługi/i });
  expect(link.getAttribute("href")).toBe("/panel/logowanie");
});
