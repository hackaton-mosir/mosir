// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { PlanResponse } from "@/src/contracts/api";
import { api } from "./api";
import { PlanScreen } from "./plan";
import { useResource } from "./use-resource";

vi.mock("./api", async (importOriginal) => ({
  ...await importOriginal<typeof import("./api")>(),
  api: vi.fn(),
}));
vi.mock("./use-resource");
vi.mock("./shared", () => ({
  FacilityHeading: ({ children }: { children: React.ReactNode }) => children,
  FacilityNav: () => null,
  ErrorState: () => null,
  LoadingState: () => null,
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("keeps the old plan and an empty draft out of automatic validation", async () => {
  vi.useFakeTimers();
  const id = "orlik-krasnicka";
  const legacyYaml = "extends: orlik-samoobslugowy\n";
  const current = { number: 1, status: "published", publishedAt: null, createdBy: null, yaml: legacyYaml } as const;
  const data: PlanResponse = {
    serverNow: "2026-12-11T10:00:00Z",
    facilityId: id, canPublish: true, legacyFormat: true, current, versions: [current], template: null, dictionary: [],
    summary: {
      name: "Orlik Kraśnicka", slug: id, type: "orlik", template: null,
      resources: [{ name: "boisko", capacityLabel: "Całe boisko" }],
      booking: { types: ["single"], slotMinutes: 60, granularityMinutes: 15, maxSlots: 2, leadMinutes: 30,
        horizonDays: 30, holdMinutes: 15, cancelUntilHours: 24, maxActiveHoldsPerEmail: 3,
        recurring: { horizonDays: 180, minOccurrences: 2 } },
      schoolWeekly: [], schoolSettingKeys: [], operatorHoursSettingKey: "godziny_dostepnosci", pricingSettingKey: "cennik",
      settings: [], devices: [], paths: [], activePath: "default", valid: { beforeMinutes: 10, afterMinutes: 5 },
      rules: [], actions: [], webhooks: [], extraSchedules: [], messages: [],
    },
  };
  vi.mocked(useResource).mockReturnValue({
    data, loading: false, error: undefined, receivedAt: undefined, refresh: vi.fn(),
  });
  vi.mocked(api).mockResolvedValue({
    ok: false, warnings: [], errors: [{ code: "dsl", line: 1, column: 1, message: "Nieznana sekcja „extends”." }],
    summary: null, changedSections: [],
  });
  render(createElement(PlanScreen, { id }));
  await act(() => vi.advanceTimersByTimeAsync(700));
  expect(api).not.toHaveBeenCalled();

  const editor = screen.getByRole("textbox", { name: "Plan obiektu w YAML" });
  fireEvent.change(editor, { target: { value: `${legacyYaml}rules: []\n` } });
  await act(() => vi.advanceTimersByTimeAsync(700));
  expect(screen.getByText("Nieznana sekcja „extends”.")).toBeTruthy();

  fireEvent.change(editor, { target: { value: "" } });
  await act(() => vi.advanceTimersByTimeAsync(700));
  expect(api).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Nieznana sekcja „extends”.")).toBeNull();
  expect(screen.getByText("Plan jest pusty. Dodaj sekcję spaces z co najmniej jedną przestrzenią.")).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Sprawdź" }).disabled).toBe(true);
});
