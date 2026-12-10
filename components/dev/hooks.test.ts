// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { errorMessage, useDevAction, useDevQuery } from "./hooks";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const flush = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe("errorMessage", () => {
  it("uses the message of a real Error", () => {
    expect(errorMessage(new Error("Zamek offline"))).toBe("Zamek offline");
  });

  it("falls back to a generic Polish message for anything else", () => {
    const generic = "Nie udało się wykonać operacji. Spróbuj ponownie.";
    expect(errorMessage("boom")).toBe(generic);
    expect(errorMessage(undefined)).toBe(generic);
    expect(errorMessage({ message: "not an Error instance" })).toBe(generic);
  });
});

describe("useDevQuery", () => {
  it("is loading until the first result, then exposes the data", async () => {
    const load = vi.fn(async () => ["lock-1"]);
    const { result } = renderHook(() => useDevQuery(load, 0));

    expect(result.current.loading).toBe(true);
    expect(result.current.data).toBeUndefined();
    expect(result.current.error).toBeUndefined();
    await waitFor(() => expect(result.current.data).toEqual(["lock-1"]));
    expect(result.current.loading).toBe(false);
    expect(result.current.receivedAt).toBeGreaterThan(0);
  });

  it("reports a failure as a message and stops loading", async () => {
    const load = vi.fn(async () => { throw new Error("Brak połączenia"); });
    const { result } = renderHook(() => useDevQuery(load, 0));

    await waitFor(() => expect(result.current.error).toBe("Brak połączenia"));
    expect(result.current.loading).toBe(false);
    expect(result.current.data).toBeUndefined();
  });

  it("keeps the last data when a later poll fails", async () => {
    vi.useFakeTimers();
    const load = vi.fn<() => Promise<string>>().mockResolvedValueOnce("fresh").mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => useDevQuery(load, 1000));

    await flush(0);
    expect(result.current.data).toBe("fresh");
    await flush(1000);
    expect(result.current).toMatchObject({ data: "fresh", error: "offline", loading: false });
  });

  it("polls every interval, 2 seconds by default", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => 1);
    renderHook(() => useDevQuery(load));

    await flush(0);
    expect(load).toHaveBeenCalledTimes(1);
    await flush(1999);
    expect(load).toHaveBeenCalledTimes(1);
    await flush(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("loads once when the interval is 0", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => 1);
    renderHook(() => useDevQuery(load, 0));
    await flush(0);
    await flush(60_000);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("reloads on demand", async () => {
    const load = vi.fn<() => Promise<number>>().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
    const { result } = renderHook(() => useDevQuery(load, 0));
    await waitFor(() => expect(result.current.data).toBe(1));

    act(() => result.current.reload());
    await waitFor(() => expect(result.current.data).toBe(2));
  });

  it("aborts the request and stops polling on unmount", async () => {
    vi.useFakeTimers();
    const load = vi.fn<(signal?: AbortSignal) => Promise<number>>(async () => 1);
    const { unmount } = renderHook(() => useDevQuery(load, 1000));
    await flush(0);

    const signal = load.mock.calls[0][0] as AbortSignal;
    unmount();
    expect(signal.aborted).toBe(true);
    await flush(10_000);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("ignores a response that arrives after unmount", async () => {
    let resolve: (value: string) => void = () => {};
    const load = vi.fn(() => new Promise<string>((r) => { resolve = r; }));
    const { result, unmount } = renderHook(() => useDevQuery(load, 0));

    unmount();
    await act(async () => { resolve("late"); });
    expect(result.current.data).toBeUndefined();
  });
});

describe("useDevAction", () => {
  it("is idle at first", () => {
    const { result } = renderHook(() => useDevAction());
    expect(result.current).toMatchObject({ busy: false, error: undefined, message: undefined });
  });

  it("is busy while the operation runs and then shows its result message", async () => {
    let finish: (message: string) => void = () => {};
    const { result } = renderHook(() => useDevAction());

    let running!: Promise<void>;
    act(() => { running = result.current.run(() => new Promise<string>((resolve) => { finish = resolve; })); });
    expect(result.current.busy).toBe(true);

    await act(async () => { finish("Kod wgrany"); await running; });
    expect(result.current).toMatchObject({ busy: false, message: "Kod wgrany", error: undefined });
  });

  it("shows no message when the operation returns nothing", async () => {
    const { result } = renderHook(() => useDevAction());
    await act(async () => { await result.current.run(async () => {}); });
    expect(result.current).toMatchObject({ busy: false, message: undefined, error: undefined });
  });

  it("shows the error and becomes idle again when the operation fails", async () => {
    const { result } = renderHook(() => useDevAction());
    await act(async () => { await result.current.run(async () => { throw new Error("Zamek nie odpowiada"); }); });
    expect(result.current).toMatchObject({ busy: false, error: "Zamek nie odpowiada", message: undefined });
  });

  it("clears the previous outcome when the next operation starts", async () => {
    const { result } = renderHook(() => useDevAction());
    await act(async () => { await result.current.run(async () => { throw new Error("pierwszy błąd"); }); });
    expect(result.current.error).toBe("pierwszy błąd");

    await act(async () => { await result.current.run(async () => "ok"); });
    expect(result.current).toMatchObject({ error: undefined, message: "ok" });
  });

  it("ignores a second run while one is still in progress", async () => {
    let finish: () => void = () => {};
    const first = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
    const second = vi.fn(async () => "second");
    const { result } = renderHook(() => useDevAction());

    let running!: Promise<void>;
    act(() => { running = result.current.run(first); });
    await act(async () => { await result.current.run(second); });
    expect(second).not.toHaveBeenCalled();

    await act(async () => { finish(); await running; });
    await act(async () => { await result.current.run(second); });
    expect(second).toHaveBeenCalledTimes(1);
  });
});
