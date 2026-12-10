import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { api, command, extractFieldErrors, PanelApiError } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("panel API errors", () => {
  it("retains all issues for a field and only strips a complete value prefix", () => {
    expect(
      extractFieldErrors([
        { path: ["value", 0, "to"], message: "Koniec przed początkiem" },
        { path: ["value", 0, "to"], message: "Wyrównaj do 30 min" },
        { path: ["valueType"], message: "Typ" },
      ]),
    ).toEqual({
      "0.to": ["Koniec przed początkiem", "Wyrównaj do 30 min"],
      valueType: ["Typ"],
    });
  });
  it("maps Zod issues, flattened and nested errors to the form paths", () => {
    expect(
      extractFieldErrors([
        { path: ["value", 0, "to"], message: "Koniec przed początkiem" },
      ]),
    ).toEqual({ "0.to": ["Koniec przed początkiem"] });
    expect(
      extractFieldErrors({
        fieldErrors: { "value.0.from": ["Godzina"], value: ["Wartość"] },
        formErrors: [],
      }),
    ).toEqual({ "0.from": ["Godzina"], value: ["Wartość"] });
    expect(
      extractFieldErrors({ value: { 0: { from: { _errors: ["Godzina"] } } } }),
    ).toEqual({ "0.from": ["Godzina"] });
  });

  it("validates every JSON response and sends same-origin credentials without caching", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ count: "wrong" }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      api("/test", z.object({ count: z.number() })),
    ).rejects.toMatchObject({ code: "invalid_response" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/test",
      expect.objectContaining({
        credentials: "same-origin",
        cache: "no-store",
      }),
    );
  });

  it("keeps conflict messages actionable and exposes field errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            error: "setting_version_conflict",
            message: "conflict",
            details: { fieldErrors: { value: ["Zmiana"] } },
          },
          { status: 409 },
        ),
      ),
    );
    try {
      await api("/test", z.unknown());
      throw new Error("Expected rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(PanelApiError);
      expect((error as PanelApiError).message).toContain("Odśwież stronę");
      expect((error as PanelApiError).fieldErrors).toEqual({
        value: ["Zmiana"],
      });
    }
  });

  it("supports commands returning 204 without trying to read JSON", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await command("/dispatch/devices/brama/unlock", "POST", {
      reason: "Pomoc przy wejściu",
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/dispatch/devices/brama/unlock",
      expect.objectContaining({
        method: "POST",
        body: '{"reason":"Pomoc przy wejściu"}',
      }),
    );
  });
});
