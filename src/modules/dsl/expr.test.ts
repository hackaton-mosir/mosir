import { describe, expect, it } from "vitest";
import { EvalError, ExprError, UNKNOWN, chainsIn, evaluate, parseExpr, printExpr, type HostObject, type Scope } from "./expr";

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

  it("compares dates by time and adds durations on either side", async () => {
    const start = new Date("2026-12-15T18:00:00Z");
    expect(await run("start == other", { start, other: new Date("2026-12-15T18:00:00Z") })).toBe(true);
    expect(await run("start != other", { start, other: new Date("2026-12-15T18:30:00Z") })).toBe(true);
    expect(await run("30m + start", { start })).toEqual(new Date("2026-12-15T18:30:00Z"));
    expect(await run("start + 30m", { start })).toEqual(new Date("2026-12-15T18:30:00Z"));
    expect(await run("end - start", { start, end: new Date("2026-12-15T19:30:00Z") })).toBe(5_400_000);
    expect(await run("start in from..to", { start, from: new Date("2026-12-15T17:00:00Z"), to: start })).toBe(true);
    expect(await run("start <= now", { start, now: start })).toBe(true);
  });

  it("does plain arithmetic, text joining and negative numbers", async () => {
    expect(await run("-limit * 2 + 1.5", { limit: 3 })).toBe(-4.5);
    expect(await run("price / 4", { price: 1000 })).toBe(250);
    expect(await run("'Kort ' + n", { n: 2 })).toBe("Kort 2");
    expect(await run("\"Cytat: \\\"A\\\"\"")).toBe('Cytat: "A"');
    expect(await run("note == null or note == ''", { note: "" })).toBe(true);
  });

  it("reads plain objects safely: missing properties are null, not errors", async () => {
    expect(await run("customer.name", { customer: { name: "Ala" } })).toBe("Ala");
    expect(await run("customer.phone", { customer: { name: "Ala" } })).toBeNull();
    expect(await run("customer.name.first", { customer: { name: "Ala" } })).toBeNull();
    expect(await run("booking.note", { booking: null })).toBeNull();
    expect(await run("device.is_open", { device: { host: true } satisfies HostObject })).toBeNull();
    expect(await run("missing + 1", { missing: null })).toBeNull();
  });

  it("passes positional and named arguments to host methods", async () => {
    let seen: unknown;
    const hala: HostObject = { host: true, call: (_name, args) => { seen = args; return true; } };
    await run("hala.free(start, for = 30m)", { hala, start: "x" });
    expect(seen).toEqual({ positional: ["x"], named: { for: 1_800_000 } });
  });

  it("explains runtime mistakes with the position of the culprit", async () => {
    const at = async (src: string, vars: Record<string, unknown> = {}) => {
      try { await run(src, vars); } catch (e) { return [(e as EvalError).message, (e as EvalError).at]; }
      throw new Error(`no error for ${src}`);
    };
    expect(await at("limit / 0", { limit: 3 })).toEqual(["Dzielenie przez zero", 6]);
    expect(await at("limit % 0", { limit: 3 })).toEqual(["Dzielenie przez zero", 6]);
    expect(await at("-name", { name: "Ala" })).toEqual(["Minus działa tylko na liczbach", 0]);
    expect(await at("name * 2", { name: "Ala" })).toEqual([expect.stringContaining("„*” wymaga liczb"), 5]);
    expect(await at("x in 5", { x: 1 })).toEqual([expect.stringContaining("oczekiwano listy albo zakresu"), 2]);
    expect(await at("customer.notify()", { customer: { name: "Ala" } })).toEqual(["„notify” nie jest metodą", 9]);
    expect(await at("(a)(1)")).toEqual([expect.stringContaining("tylko metodę obiektu"), 3]);
  });

  it("rejects malformed expressions with the position of the problem", () => {
    const at = (src: string) => { try { parseExpr(src); } catch (e) { return [(e as ExprError).message, (e as ExprError).at]; } throw new Error(src); };
    expect(at("  ")).toEqual(["Puste wyrażenie", 0]);
    expect(at("'abc")).toEqual(["Niezamknięty tekst w cudzysłowie", 0]);
    expect(at("a # b")).toEqual(["Nieznany znak „#”", 2]);
    expect(at("(a + b")).toEqual(["Oczekiwano „)”", 6]);
    expect(at("[a, b")).toEqual(["Oczekiwano „]”", 5]);
    expect(at("booking.")).toEqual(["Po kropce oczekiwano nazwy", 8]);
    expect(at("limit > 5.")).toEqual(["Po kropce oczekiwano nazwy", 10]);
    expect(at("a and or b")).toEqual(["Nieoczekiwane słowo „or”", 6]);
  });

  it("parses calls without arguments and literal keywords", async () => {
    let called = "";
    const ticket: HostObject = { host: true, call: (name) => { called = name; return null; } };
    expect(await run("ticket.resend() == null", { ticket })).toBe(true);
    expect(called).toBe("resend");
    expect(await run("true and not false")).toBe(true);
  });

  it("lists every reference chain, including those inside call arguments", () => {
    const chains = chainsIn(parseExpr("bookings.where(space = hala, date = input.until).count > limit"));
    expect(chains.map((c) => [c.root, c.segments.map((s) => s.name)])).toEqual([
      ["bookings", ["where", "count"]], ["hala", []], ["input", ["until"]], ["limit", []],
    ]);
  });

  it("finds names inside computed objects too, so the validator checks them", () => {
    const roots = (src: string) => chainsIn(parseExpr(src)).map((c) => c.root);
    expect(roots("(start + przerwa).day")).toEqual(["start", "przerwa"]);
    expect(roots("(akcja)(limit)")).toEqual(["akcja", "limit"]);
  });
});

describe("printing expressions", () => {
  const shape = (src: string) => JSON.parse(JSON.stringify(parseExpr(src), (k, v) => (k === "at" ? undefined : v)));
  it.each([
    ["customer.group == residents and bookings.where(customer = customer, week = booking.week).count >= weekly_limit"],
    ["(a or b) and not c"], ["a or (b or c)"], ["not (a == b)"], ["a - (b - c)"], ["(a + b) * c"], ["-(a + b)"], ["- -a"],
    ["start + 30m"], ["price * 80%"], ["20zł"], ["1.5h"], ["x % 2 == 0"], ["(a == b) == c"], ["1..5"], ["(a..b).x"],
    ["[1, \"dwa\", [x]]"], ["f()(1)"], ["(start + przerwa).day"], ["'pojedyncze'"], ["\"z \\\"cudzysłowem\\\" i \\\\\""], ["true or null"],
  ])("%s prints back to the same tree", (src) => {
    const printed = printExpr(parseExpr(src));
    expect(shape(printed)).toEqual(shape(src));
  });
  it("writes canonical text", () => {
    expect(printExpr(parseExpr("a+b*c"))).toBe("a + b * c");
    expect(printExpr(parseExpr("bookings.where(space=hala).count>=2"))).toBe("bookings.where(space = hala).count >= 2");
    expect(printExpr(parseExpr("'tekst'"))).toBe("\"tekst\"");
  });
});
