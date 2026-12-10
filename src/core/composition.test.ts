import { afterEach, expect, it, vi } from "vitest";
import { bootstrap, registerModule } from "@/src/composition";
import { createCtx } from "./execution";
import type { Tx } from "./db";

afterEach(() => vi.unstubAllEnvs());
it("boots idempotently and supports modules registered before and after bootstrap", async () => {
  vi.stubEnv("DEV_MODULES", "1");
  const calls: string[] = [];
  const stop = registerModule({ name: "test-first", events: { "light.switched": [async () => { calls.push("a"); }, async () => { calls.push("b"); }] } });
  bootstrap(); bootstrap();
  const lateStop = registerModule({ name: "test-late", events: { "light.switched": async () => { calls.push("c"); } } });
  const tx = { insert: () => ({ values: () => ({ returning: async () => [{ id: 1 }] }) }) } as unknown as Tx;
  try {
    await createCtx(tx, { now: new Date("2026-12-15T17:00:00Z") }).emit("light.switched", { on: true });
    expect(calls).toEqual(["a", "b", "c"]);
  } finally { stop(); lateStop(); }
});
