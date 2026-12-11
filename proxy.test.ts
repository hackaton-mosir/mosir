import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";
import { DomainError } from "@/src/core/errors";
import { requireStaff } from "@/src/server/session";

vi.mock("@/src/server/session", () => ({ requireStaff: vi.fn() }));
beforeEach(() => { vi.stubEnv("DEV_MODULES", "1"); vi.mocked(requireStaff).mockReset(); });
afterEach(() => vi.unstubAllEnvs());
const request = (path: string, cookie?: string) => new NextRequest(`http://localhost:3000${path}`, { headers: cookie ? { cookie } : {} });
it("preserves the intended panel or dispatcher path when redirecting to login", async () => {
  for (const path of ["/panel/obiekty/abc/plan", "/dyspozytor?status=open"]) {
    const response = await proxy(request(path));
    const location = new URL(response.headers.get("location")!);
    expect(location.pathname).toBe("/panel/logowanie");
    expect(location.searchParams.get("next")).toBe(path);
  }
  expect(requireStaff).not.toHaveBeenCalled();
});
it("redirects a valid signed-in account away from login to its safe destination", async () => {
  vi.mocked(requireStaff).mockResolvedValue({ userId: "user", sv: 1, exp: 9999999999, role: "operator", schoolId: null });
  const response = await proxy(request("/panel/logowanie?next=%2Fdyspozytor", "session=valid"));
  expect(response.headers.get("location")).toBe("http://localhost:3000/dyspozytor");
  const unsafe = await proxy(request("/panel/logowanie?next=https://evil.example", "session=valid"));
  expect(unsafe.headers.get("location")).toBe("http://localhost:3000/panel");
});
it("lets a revoked or expired cookie reach login and clears it instead of creating a redirect loop", async () => {
  vi.mocked(requireStaff).mockRejectedValue(new DomainError("unauthorized"));
  const response = await proxy(request("/panel/logowanie", "session=revoked"));
  expect(response.headers.get("location")).toBeNull();
  expect(response.cookies.get("session")?.value).toBe("");
});
it("propagates database failures and hides demo tools when disabled", async () => {
  vi.mocked(requireStaff).mockRejectedValue(new Error("Database unavailable"));
  await expect(proxy(request("/panel/logowanie", "session=valid"))).rejects.toThrow("Database unavailable");
  vi.stubEnv("DEV_MODULES", "0");
  expect((await proxy(request("/dev"))).status).toBe(404);
  expect((await proxy(request("/api/v1/dev/mailbox"))).status).toBe(404);
  expect((await proxy(request("/panel/logowanie"))).headers.get("location")).toBeNull();
});

it("allows password setup and reset pages without a session, including with a revoked cookie", async () => {
  for (const path of ["/panel/haslo/private-link", "/panel/logowanie/reset", "/panel/logowanie/reset/"]) {
    for (const cookie of [undefined, "session=revoked"]) {
      const response = await proxy(request(path, cookie));
      expect(response.headers.get("location")).toBeNull();
    }
  }
  expect(requireStaff).not.toHaveBeenCalled();
});
