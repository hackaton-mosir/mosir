import { describe, expect, it } from "vitest";
import type { Tx } from "./db";
import { createCtx } from "./execution";
import { EventDepthError, registerEventHandler, emit } from "./events";

describe("transactional events", () => {
  it("U-C1: aborts a recursive emit after eight events, including direct emit calls", async () => {
    const inserted: Record<string, unknown>[] = [];
    const tx = { insert: () => ({ values: (value: Record<string, unknown>) => {
      inserted.push(value);
      return { returning: async () => [{ id: inserted.length }] };
    } }) } as unknown as Tx;
    const stop = registerEventHandler("light.switched", async (ctx, payload) => emit(ctx, "light.switched", payload));
    const ctx = createCtx(tx, { now: new Date("2026-12-15T17:00:00Z"), correlationId: "correlation" });
    try {
      await expect(ctx.emit("light.switched", { on: true })).rejects.toBeInstanceOf(EventDepthError);
      expect(inserted).toHaveLength(8);
      expect(inserted[0].causationId).toBeUndefined();
      expect(inserted[7]).toMatchObject({ correlationId: "correlation", causationId: "7" });
    } finally { stop(); }
  });
  it("calls registered handlers in order and carries a fixed context timestamp", async () => {
    const tx = { insert: () => ({ values: () => ({ returning: async () => [{ id: 1 }] }) }) } as unknown as Tx;
    const order: number[] = [];
    const fixed = new Date("2026-12-15T17:00:00Z");
    const off1 = registerEventHandler("light.switched", async (ctx) => { expect(ctx.now).toBe(fixed); order.push(1); });
    const off2 = registerEventHandler("light.switched", async () => { order.push(2); });
    try { await createCtx(tx, { now: fixed }).emit("light.switched", { on: false }); expect(order).toEqual([1, 2]); }
    finally { off1(); off2(); }
  });
});
