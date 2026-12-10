import { describe, expect, it } from "vitest";
import { ExprError, UNKNOWN, chainsIn, evaluate, parseExpr, type HostObject, type Scope } from "./expr";

const scope = (vars: Record<string, unknown>): Scope => ({ lookup: (name) => (name in vars ? vars[name] : UNKNOWN) });
const run = (src: string, vars: Record<string, unknown> = {}) => evaluate(parseExpr(src), scope(vars));

describe("expressions", () => {
  it("reads durations as milliseconds, money as grosze and percents as fractions", async () => {
    expect(await run("30m")).toBe(1_800_000);
    expect(await run("2h + 15m")).toBe(8_100_000);
    expect(await run("20zł")).toBe(2000);
    expect(await run("price * 0.7", { price: 12000 })).toBe(8400);
    expect(await run("100%")).toBe(1);
    expect(await run("price + 5zł", { price: 1000 })).toBe(1500);
  });

  it("tells modulo from percent by spacing", async () => {
    expect(await run("count % 3 == 0", { count: 6 })).toBe(true);
    expect(await run("10 % 4")).toBe(2);
  });

  it("does time arithmetic and comparisons on dates", async () => {
    const start = new Date("2026-12-15T18:00:00Z");
    expect(await run("start - 10m", { start })).toEqual(new Date("2026-12-15T17:50:00Z"));
    expect(await run("start - now < 3h", { start, now: new Date("2026-12-15T16:00:00Z") })).toBe(true);
  });

  it("treats unknown bare names as symbols, so groups and weekdays read naturally", async () => {
    expect(await run("group == clubs", { group: "clubs" })).toBe(true);
    expect(await run("weekday in [sat, sun]", { weekday: "sun" })).toBe(true);
    expect(await run("x in 1..5", { x: 5 })).toBe(true);
  });

  it("calls host objects with named arguments: bookings.where(…).count", async () => {
    const seen: unknown[] = [];
    const bookings: HostObject = {
      host: true,
      call: (name, args) => { seen.push([name, args.named]); return { host: true, get: (prop: string) => (prop === "count" ? 2 : null) } satisfies HostObject; },
    };
    expect(await run("bookings.where(customer = me, date = today).count >= 2", { bookings, me: "a@b.pl", today: "2026-12-15" })).toBe(true);
    expect(seen).toEqual([["where", { customer: "a@b.pl", date: "2026-12-15" }]]);
  });

  it("short-circuits and/or and treats missing values as false in comparisons", async () => {
    expect(await run("false and boom.x", { boom: null })).toBe(false);
    expect(await run("missing > 3", { missing: null })).toBe(false);
    expect(await run("not done", { done: false })).toBe(true);
  });

  it("reports syntax errors with their position", () => {
    expect(() => parseExpr("a == ")).toThrow(ExprError);
    try { parseExpr("booking.start ++ 3"); } catch (e) { expect((e as ExprError).at).toBe(15); }
    expect(() => parseExpr("x = 3")).toThrow(/dalszy ciąg/);
  });

  it("lists every reference chain, including those inside call arguments", () => {
    const chains = chainsIn(parseExpr("bookings.where(space = hala, date = input.until).count > limit"));
    expect(chains.map((c) => [c.root, c.segments.map((s) => s.name)])).toEqual([
      ["bookings", ["where", "count"]], ["hala", []], ["input", ["until"]], ["limit", []],
    ]);
  });
});
