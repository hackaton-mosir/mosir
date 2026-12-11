// @vitest-environment jsdom
import { createElement } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { RecoveryForm } from "./RecoveryForm";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function submit() {
  render(createElement(RecoveryForm));
  fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "person@example.test" } });
  fireEvent.submit(screen.getByRole("button", { name: /Wyślij linki/ }).closest("form")!);
}
it("sends email to the real endpoint, disables sending and shows neutral success", async () => {
  let finish!: (response: Response) => void;
  const fetch = vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; }));
  vi.stubGlobal("fetch", fetch);
  submit();
  expect(screen.getByRole("button", { name: /Wysyłanie/ }).hasAttribute("disabled")).toBe(true);
  expect(fetch).toHaveBeenCalledWith("/api/v1/my-reservations", expect.objectContaining({ method: "POST", body: '{"email":"person@example.test"}' }));
  finish(new Response("{}", { status: 202 }));
  await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Jeśli mamy rezerwacje"));
});
it("shows a rate-limit error and permits retry", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 429 })));
  submit();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Zbyt wiele prób"));
  expect(screen.getByRole("button", { name: /Wyślij linki/ }).hasAttribute("disabled")).toBe(false);
});
it("shows connection errors without claiming mail was sent", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Offline")));
  submit();
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Sprawdź połączenie"));
  expect(screen.getByRole("status").textContent).toBe("");
});
