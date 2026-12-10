// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { PanelApiError } from "./api";
import { useResource } from "./use-resource";

const Items = z.object({ items: z.array(z.string()) });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useResource", () => {
  it("starts loading, then exposes the parsed data and when it arrived", async () => {
    fetchMock.mockResolvedValue(json({ items: ["a"] }));
    const { result } = renderHook(() => useResource("/panel/things", Items));

    expect(result.current).toMatchObject({ loading: true, data: undefined, error: undefined });
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.data).toEqual({ items: ["a"] });
    expect(result.current.receivedAt).toBeTypeOf("number");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/panel/things");
  });

  it("surfaces an API error with its message and no data", async () => {
    fetchMock.mockResolvedValue(json({ error: "forbidden", message: "Brak uprawnień" }, 403));
    const { result } = renderHook(() => useResource("/panel/things", Items));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toBeUndefined();
    expect(result.current.error).toBeInstanceOf(PanelApiError);
    expect((result.current.error as PanelApiError).message).toBe("Brak uprawnień");
  });

  it("rejects a response that does not match the schema", async () => {
    fetchMock.mockResolvedValue(json({ items: "nope" }));
    const { result } = renderHook(() => useResource("/panel/things", Items));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toBeUndefined();
    expect((result.current.error as PanelApiError).code).toBe("invalid_response");
  });

  it("never shows the previous path's data after the path changes", async () => {
    fetchMock.mockImplementation(async (url: string) => json({ items: [url] }));
    const { result, rerender } = renderHook(({ path }) => useResource(path, Items), { initialProps: { path: "/one" } });
    await waitFor(() => expect(result.current.data).toEqual({ items: ["/api/v1/one"] }));

    rerender({ path: "/two" });
    expect(result.current).toMatchObject({ loading: true, data: undefined, error: undefined, receivedAt: undefined });

    await waitFor(() => expect(result.current.data).toEqual({ items: ["/api/v1/two"] }));
    expect(result.current.loading).toBe(false);
  });

  it("refetches when refresh is called", async () => {
    fetchMock.mockResolvedValueOnce(json({ items: ["old"] })).mockResolvedValueOnce(json({ items: ["new"] }));
    const { result } = renderHook(() => useResource("/panel/things", Items));
    await waitFor(() => expect(result.current.data).toEqual({ items: ["old"] }));

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.data).toEqual({ items: ["new"] }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the last good data next to the error when a later fetch fails", async () => {
    fetchMock.mockResolvedValueOnce(json({ items: ["ok"] })).mockResolvedValueOnce(json({ error: "http_error" }, 500));
    const { result } = renderHook(() => useResource("/panel/things", Items));
    await waitFor(() => expect(result.current.data).toEqual({ items: ["ok"] }));

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.error).toBeInstanceOf(PanelApiError));
    expect(result.current.data).toEqual({ items: ["ok"] });
    expect(result.current.loading).toBe(false);
  });

  it("drops the failure after the next successful fetch", async () => {
    fetchMock.mockResolvedValueOnce(json({ error: "http_error" }, 500)).mockResolvedValueOnce(json({ items: ["back"] }));
    const { result } = renderHook(() => useResource("/panel/things", Items));
    await waitFor(() => expect(result.current.error).toBeDefined());

    act(() => result.current.refresh());
    await waitFor(() => expect(result.current.data).toEqual({ items: ["back"] }));
    expect(result.current.error).toBeUndefined();
  });

  describe("polling", () => {
    const flush = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

    it("fetches again one interval after each response finishes", async () => {
      vi.useFakeTimers();
      fetchMock.mockImplementation(async () => json({ items: ["x"] }));
      renderHook(() => useResource("/panel/things", Items, 5000));

      await flush(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await flush(4999);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      await flush(1);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      await flush(5000);
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });

    it("keeps polling after a failed request", async () => {
      vi.useFakeTimers();
      fetchMock.mockImplementation(async () => json({ error: "http_error" }, 500));
      renderHook(() => useResource("/panel/things", Items, 1000));

      await flush(0);
      await flush(1000);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("does not overlap requests: the next one waits for the slow one to finish", async () => {
      vi.useFakeTimers();
      let release: () => void = () => {};
      fetchMock.mockImplementation(() => new Promise<Response>((resolve) => { release = () => resolve(json({ items: [] })); }));
      renderHook(() => useResource("/panel/things", Items, 1000));

      await flush(0);
      await flush(10_000);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      release();
      await flush(0);
      await flush(1000);
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("stops polling and aborts the request in flight on unmount", async () => {
      vi.useFakeTimers();
      fetchMock.mockImplementation(async () => json({ items: [] }));
      const { unmount } = renderHook(() => useResource("/panel/things", Items, 1000));
      await flush(0);

      const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;
      unmount();
      expect(signal.aborted).toBe(true);
      await flush(10_000);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("does not schedule another poll when the response arrives after unmount", async () => {
      vi.useFakeTimers();
      let release: () => void = () => {};
      fetchMock.mockImplementation(() => new Promise<Response>((resolve) => { release = () => resolve(json({ items: [] })); }));
      const { unmount } = renderHook(() => useResource("/panel/things", Items, 1000));
      await flush(0);

      unmount();
      release();
      await flush(0);
      await flush(10_000);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("does not poll when no interval is given", async () => {
      vi.useFakeTimers();
      fetchMock.mockImplementation(async () => json({ items: [] }));
      renderHook(() => useResource("/panel/things", Items));
      await flush(0);
      await flush(60_000);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});
