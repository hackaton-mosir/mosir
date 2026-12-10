import { afterEach, describe, expect, it, vi } from "vitest";
import { devApi } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("dev HTTP boundary", () => {
  it("encodes device IDs and sends validated JSON, accepting 204 actions", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(devApi.connectivity("gate/1", false)).resolves.toBeUndefined();
    expect(fetcher).toHaveBeenCalledWith("/api/v1/dev/sim/devices/gate%2F1/connectivity", expect.objectContaining({
      method: "POST", body: '{"online":false}', cache: "no-store",
    }));
  });
  it("rejects malformed success payloads rather than substituting demo data", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ now: "invalid" })));
    await expect(devApi.clock()).rejects.toThrow("kontraktu");
  });
  it("presents the shared backwards-clock message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "clock_backwards" }, { status: 422 })));
    await expect(devApi.setClock("2026-12-15T16:00:00Z")).rejects.toThrow("Zegara nie cofamy. Użyj resetu.");
  });
  it("handles an unavailable backend that returns HTML", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<h1>404</h1>", { status: 404 })));
    await expect(devApi.mailbox()).rejects.toThrow("HTTP 404");
  });
  it("does not accept an accidental 200 response for a 204-only action", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({})));
    await expect(devApi.gatewayAction("session", "pay")).rejects.toThrow("HTTP 204");
  });
});
