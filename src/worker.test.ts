import { beforeEach, describe, expect, it, vi } from "vitest";

// Boundaries only: the job queue, the business clock, the logger and real waiting.
const bootstrap = vi.hoisted(() => vi.fn());
const runDueJobs = vi.hoisted(() => vi.fn());
const withCtx = vi.hoisted(() => vi.fn());
const ensureEventLogRetention = vi.hoisted(() => vi.fn());
const now = vi.hoisted(() => vi.fn());
const logger = vi.hoisted(() => ({ error: vi.fn(), info: vi.fn(), warn: vi.fn() }));
const sleep = vi.hoisted(() => vi.fn());

vi.mock("./core/ctx", () => ({ withCtx }));
vi.mock("./modules/dispatch", () => ({ ensureEventLogRetention }));
vi.mock("./composition", () => ({ bootstrap }));
vi.mock("./core/clock", () => ({ now }));
vi.mock("./core/db", () => ({ closeDb: vi.fn() }));
vi.mock("./core/jobs", () => ({ runDueJobs }));
vi.mock("./core/logger", () => ({ logger }));
vi.mock("node:timers/promises", () => ({ setTimeout: sleep }));

import { runWorker } from "./worker";

const TICK = new Date("2026-12-15T17:40:00.000Z");

/** Lets the worker run `ticks` iterations, then aborts it during the pause. */
function stopAfter(ticks: number) {
  const controller = new AbortController();
  let waits = 0;
  sleep.mockImplementation(async () => {
    if (++waits >= ticks) controller.abort();
  });
  return controller.signal;
}

beforeEach(() => {
  vi.resetAllMocks();
  now.mockResolvedValue(TICK);
  runDueJobs.mockResolvedValue(0);
  withCtx.mockResolvedValue(undefined);
});

describe("runWorker", () => {
  it("registers the module handlers once before processing any job", async () => {
    await runWorker(stopAfter(3));
    expect(bootstrap).toHaveBeenCalledTimes(1);
    expect(bootstrap.mock.invocationCallOrder[0]).toBeLessThan(runDueJobs.mock.invocationCallOrder[0]);
  });

  it("runs the jobs due at the current business time on every tick, one second apart", async () => {
    await runWorker(stopAfter(3));
    expect(runDueJobs).toHaveBeenCalledTimes(3);
    expect(withCtx).toHaveBeenCalledTimes(3);
    expect(withCtx).toHaveBeenCalledWith({}, ensureEventLogRetention);
    expect(runDueJobs).toHaveBeenCalledWith(TICK);
    expect(sleep.mock.calls.map(([ms]) => ms)).toEqual([1000, 1000, 1000]);
  });

  it("keeps going and logs the error when a tick fails", async () => {
    const failure = new Error("db down");
    runDueJobs.mockRejectedValueOnce(failure).mockResolvedValue(0);
    await runWorker(stopAfter(2));

    expect(logger.error).toHaveBeenCalledWith("Worker iteration failed", { error: failure });
    expect(runDueJobs).toHaveBeenCalledTimes(2);
  });

  it("keeps going when reading the business clock fails", async () => {
    now.mockRejectedValueOnce(new Error("clock unavailable")).mockResolvedValue(TICK);
    await runWorker(stopAfter(2));

    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(runDueJobs).toHaveBeenCalledTimes(1);
  });

  it("does not process any job when it is already stopped", async () => {
    const controller = new AbortController();
    controller.abort();
    await runWorker(controller.signal);
    expect(runDueJobs).not.toHaveBeenCalled();
  });

  it("stops quietly when aborted while waiting for the next tick", async () => {
    const controller = new AbortController();
    sleep.mockImplementation(async () => {
      controller.abort();
      throw new Error("The operation was aborted");
    });
    await expect(runWorker(controller.signal)).resolves.toBeUndefined();
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("surfaces an unexpected failure of the wait itself", async () => {
    sleep.mockRejectedValue(new Error("timer broke"));
    await expect(runWorker(new AbortController().signal)).rejects.toThrow("timer broke");
  });
});
