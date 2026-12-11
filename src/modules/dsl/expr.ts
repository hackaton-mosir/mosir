/**
 * Expression language of the facility DSL: `bookings.where(space = hala, date = today).count >= 2`.
 * Pure: no loops, no assignment. Durations are milliseconds, money is grosze, percents are fractions.
 * Evaluation is async because host objects (bookings, devices) may read the database.
 */

export type Arg = { name?: string; value: Node };
export type BinOp = "+" | "-" | "*" | "/" | "%" | "==" | "!=" | "<" | "<=" | ">" | ">=" | "in" | "and" | "or";
export type Node =
  | { k: "lit"; v: string | number | boolean | null; at: number; raw?: string }
  | { k: "id"; name: string; at: number }
  | { k: "list"; items: Node[]; at: number }
  | { k: "member"; obj: Node; name: string; at: number }
  | { k: "call"; fn: Node; args: Arg[]; at: number }
  | { k: "un"; op: "-" | "not"; arg: Node; at: number }
  | { k: "bin"; op: BinOp; l: Node; r: Node; at: number }
  | { k: "range"; from: Node; to: Node; at: number };

/** `at` is the 0-based offset in the expression source. */
export class ExprError extends Error {
  constructor(message: string, readonly at: number) { super(message); }
}

type Token =
  | { t: "num"; v: number; at: number; raw: string }
  | { t: "str"; v: string; at: number }
  | { t: "id"; v: string; at: number }
  | { t: "op"; v: string; at: number }
  | { t: "end"; at: number };

const UNITS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 };
const OPS = ["==", "!=", "<=", ">=", "..", "<", ">", "+", "-", "*", "/", "%", "(", ")", "[", "]", ",", ".", "="];
const ID_START = /[\p{L}_]/u;
const ID_PART = /[\p{L}\p{N}_]/u;

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const at = i;
    if (/\d/.test(c)) {
      let j = i;
      while (j < src.length && /\d/.test(src[j])) j++;
      if (src[j] === "." && /\d/.test(src[j + 1] ?? "")) { j++; while (j < src.length && /\d/.test(src[j])) j++; }
      let v = Number(src.slice(i, j));
      const rest = src.slice(j);
      const unit = /^(ms|zł|s|m|h|d|w)(?![\p{L}\p{N}_])/u.exec(rest);
      if (unit) { v = unit[1] === "zł" ? Math.round(v * 100) : v * UNITS[unit[1]]; j += unit[1].length; }
      else if (rest[0] === "%" && !/^%\s*[\p{L}\p{N}_(]/u.test(rest)) { v = v / 100; j += 1; }
      out.push({ t: "num", v, at, raw: src.slice(i, j) }); i = j; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1; let v = "";
      while (j < src.length && src[j] !== c) { if (src[j] === "\\" && j + 1 < src.length) j++; v += src[j]; j++; }
      if (j >= src.length) throw new ExprError("Niezamknięty tekst w cudzysłowie", at);
      out.push({ t: "str", v, at }); i = j + 1; continue;
    }
    if (ID_START.test(c)) {
      let j = i + 1;
      while (j < src.length && ID_PART.test(src[j])) j++;
      out.push({ t: "id", v: src.slice(i, j), at }); i = j; continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (!op) throw new ExprError(`Nieznany znak „${c}”`, at);
    out.push({ t: "op", v: op, at }); i += op.length;
  }
  out.push({ t: "end", at: src.length });
  return out;
}

const KEYWORDS = new Set(["and", "or", "not", "in", "true", "false", "null"]);

class Parser {
  private i = 0;
  constructor(private readonly toks: Token[]) {}
  private peek() { return this.toks[this.i]; }
  private next() { return this.toks[this.i++]; }
  private isOp(v: string) { const t = this.peek(); return t.t === "op" && t.v === v; }
  private isKw(v: string) { const t = this.peek(); return t.t === "id" && t.v === v; }
  private expect(v: string) {
    const t = this.next();
    if (t.t !== "op" || t.v !== v) throw new ExprError(`Oczekiwano „${v}”`, t.at);
  }
  parse(): Node {
    const node = this.or();
    const t = this.peek();
    if (t.t !== "end") throw new ExprError("Nieoczekiwany dalszy ciąg wyrażenia", t.at);
    return node;
  }
  private or(): Node {
    let l = this.and();
    while (this.isKw("or")) { const at = this.next().at; l = { k: "bin", op: "or", l, r: this.and(), at }; }
    return l;
  }
  private and(): Node {
    let l = this.not();
    while (this.isKw("and")) { const at = this.next().at; l = { k: "bin", op: "and", l, r: this.not(), at }; }
    return l;
  }
  private not(): Node {
    if (this.isKw("not")) { const at = this.next().at; return { k: "un", op: "not", arg: this.not(), at }; }
    return this.cmp();
  }
  private cmp(): Node {
    const l = this.range();
    const t = this.peek();
    const op = t.t === "op" && ["==", "!=", "<", "<=", ">", ">="].includes(t.v) ? t.v : t.t === "id" && t.v === "in" ? "in" : null;
    if (!op) return l;
    this.next();
    return { k: "bin", op: op as BinOp, l, r: this.range(), at: t.at };
  }
  private range(): Node {
    const from = this.add();
    if (!this.isOp("..")) return from;
    const at = this.next().at;
    return { k: "range", from, to: this.add(), at };
  }
  private add(): Node {
    let l = this.mul();
    while (this.isOp("+") || this.isOp("-")) { const t = this.next() as { v: string; at: number }; l = { k: "bin", op: t.v as BinOp, l, r: this.mul(), at: t.at }; }
    return l;
  }
  private mul(): Node {
    let l = this.unary();
    while (this.isOp("*") || this.isOp("/") || this.isOp("%")) { const t = this.next() as { v: string; at: number }; l = { k: "bin", op: t.v as BinOp, l, r: this.unary(), at: t.at }; }
    return l;
  }
  private unary(): Node {
    if (this.isOp("-")) { const at = this.next().at; return { k: "un", op: "-", arg: this.unary(), at }; }
    return this.postfix();
  }
  private postfix(): Node {
    let node = this.primary();
    for (;;) {
      if (this.isOp(".")) {
        this.next();
        const t = this.next();
        if (t.t !== "id") throw new ExprError("Po kropce oczekiwano nazwy", t.at);
        node = { k: "member", obj: node, name: t.v, at: t.at };
      } else if (this.isOp("(")) {
        const at = this.next().at;
        node = { k: "call", fn: node, args: this.args(), at };
      } else return node;
    }
  }
  private args(): Arg[] {
    const args: Arg[] = [];
    if (this.isOp(")")) { this.next(); return args; }
    for (;;) {
      const t = this.peek(); const after = this.toks[this.i + 1];
      if (t.t === "id" && after.t === "op" && after.v === "=") {
        this.next(); this.next();
        args.push({ name: t.v, value: this.or() });
      } else args.push({ value: this.or() });
      if (this.isOp(",")) { this.next(); continue; }
      this.expect(")");
      return args;
    }
  }
  private primary(): Node {
    const t = this.next();
    if (t.t === "num") return { k: "lit", v: t.v, at: t.at, raw: t.raw };
    if (t.t === "str") return { k: "lit", v: t.v, at: t.at };
    if (t.t === "id") {
      if (t.v === "true" || t.v === "false") return { k: "lit", v: t.v === "true", at: t.at };
      if (t.v === "null") return { k: "lit", v: null, at: t.at };
      if (KEYWORDS.has(t.v)) throw new ExprError(`Nieoczekiwane słowo „${t.v}”`, t.at);
      return { k: "id", name: t.v, at: t.at };
    }
    if (t.t === "op" && t.v === "(") { const node = this.or(); this.expect(")"); return node; }
    if (t.t === "op" && t.v === "[") {
      const items: Node[] = [];
      if (!this.isOp("]")) for (;;) { items.push(this.or()); if (this.isOp(",")) { this.next(); continue; } break; }
      this.expect("]");
      return { k: "list", items, at: t.at };
    }
    throw new ExprError(t.t === "end" ? "Wyrażenie urywa się" : "Nieoczekiwany znak", t.at);
  }
}

export function parseExpr(src: string): Node {
  if (!src.trim()) throw new ExprError("Puste wyrażenie", 0);
  return new Parser(tokenize(src)).parse();
}

/** Moves every position in a freshly parsed tree by `delta`, e.g. from an expression to the text around it. */
export function shiftPositions(node: Node, delta: number): Node {
  node.at += delta;
  switch (node.k) {
    case "list": node.items.forEach((n) => shiftPositions(n, delta)); break;
    case "member": shiftPositions(node.obj, delta); break;
    case "call": shiftPositions(node.fn, delta); node.args.forEach((a) => shiftPositions(a.value, delta)); break;
    case "un": shiftPositions(node.arg, delta); break;
    case "bin": shiftPositions(node.l, delta); shiftPositions(node.r, delta); break;
    case "range": shiftPositions(node.from, delta); shiftPositions(node.to, delta); break;
  }
  return node;
}

/** Parses, or returns the syntax error to report. Anything else is a bug and propagates. */
export function tryParseExpr(src: string): Node | ExprError {
  try { return parseExpr(src); } catch (e) {
    /* v8 ignore next -- only syntax errors are expected; anything else is a bug and must surface */
    if (!(e instanceof ExprError)) throw e;
    return e;
  }
}

const PREC: Record<BinOp, number> = { or: 1, and: 2, "==": 4, "!=": 4, "<": 4, "<=": 4, ">": 4, ">=": 4, in: 4, "+": 6, "-": 6, "*": 7, "/": 7, "%": 7 };

/** Writes a tree back as source that parses to the same tree. Numbers keep how they were written (30m, 100%, 20zł). */
export function printExpr(node: Node): string {
  return print(node)[0];
}

function print(node: Node): [string, number] {
  const wrap = (n: Node, min: number) => { const [text, prec] = print(n); return prec < min ? `(${text})` : text; };
  switch (node.k) {
    case "lit":
      if (node.raw !== undefined) return [node.raw, 9];
      if (typeof node.v === "string") return [`"${node.v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`, 9];
      return [String(node.v), 9];
    case "id": return [node.name, 9];
    case "list": return [`[${node.items.map(printExpr).join(", ")}]`, 9];
    case "member": return [`${wrap(node.obj, 9)}.${node.name}`, 9];
    case "call": return [`${wrap(node.fn, 9)}(${node.args.map((a) => (a.name ? `${a.name} = ` : "") + printExpr(a.value)).join(", ")})`, 9];
    case "un": return node.op === "not" ? [`not ${wrap(node.arg, 3)}`, 3] : [`-${wrap(node.arg, 8)}`, 8];
    case "range": return [`${wrap(node.from, 6)}..${wrap(node.to, 6)}`, 5];
    case "bin": {
      const p = PREC[node.op];
      // Comparisons do not chain; the others are left-associative, so only the right side needs a tighter level.
      return [`${wrap(node.l, p === 4 ? 5 : p)} ${node.op} ${wrap(node.r, p + 1)}`, p];
    }
  }
}

// ---------------------------------------------------------------- static view

/** A reference like `bookings.where(…).count`: root name plus member/call segments. */
export type Chain = { root: string; at: number; segments: { name: string; at: number; args?: Arg[] }[] };

/** Flattens `a.b(c).d` into a chain; null when the root is not a name (e.g. a literal). */
export function chainOf(node: Node): Chain | null {
  const segments: Chain["segments"] = [];
  let cur: Node = node;
  for (;;) {
    if (cur.k === "member") { segments.unshift({ name: cur.name, at: cur.at }); cur = cur.obj; }
    else if (cur.k === "call" && cur.fn.k === "member") {
      segments.unshift({ name: cur.fn.name, at: cur.fn.at, args: cur.args });
      cur = cur.fn.obj;
    } else if (cur.k === "id") return { root: cur.name, at: cur.at, segments };
    else return null;
  }
}

/** Every outermost reference chain in an expression, including those nested in arguments. */
export function chainsIn(node: Node): Chain[] {
  const out: Chain[] = [];
  const visit = (n: Node) => {
    const chain = n.k === "id" || n.k === "member" || n.k === "call" ? chainOf(n) : null;
    if (chain) {
      out.push(chain);
      for (const s of chain.segments) for (const a of s.args ?? []) visit(a.value);
      return;
    }
    switch (n.k) {
      case "list": n.items.forEach(visit); break;
      case "un": visit(n.arg); break;
      case "bin": visit(n.l); visit(n.r); break;
      case "range": visit(n.from); visit(n.to); break;
      case "call": visit(n.fn); n.args.forEach((a) => visit(a.value)); break;
      case "member": visit(n.obj); break;
    }
  };
  visit(node);
  return out;
}

// ---------------------------------------------------------------- evaluation

/** Values the engine exposes to expressions (bookings, devices, queries). */
export interface HostObject {
  readonly host: true;
  get?(name: string): unknown;
  call?(name: string, args: EvalArgs): unknown;
}
export type EvalArgs = { positional: unknown[]; named: Record<string, unknown> };
export type Range = { range: true; from: unknown; to: unknown };
export type Scope = { lookup(name: string): unknown };

export const UNKNOWN = Symbol("unknown");
export class EvalError extends Error {
  constructor(message: string, readonly at: number) { super(message); }
}

export const isHost = (v: unknown): v is HostObject => typeof v === "object" && v !== null && (v as HostObject).host === true;
const isRange = (v: unknown): v is Range => typeof v === "object" && v !== null && (v as Range).range === true;
const num = (v: unknown) => (v instanceof Date ? v.getTime() : v);

export function valuesEqual(a: unknown, b: unknown): boolean {
  if (a instanceof Date || b instanceof Date) return num(a) === num(b);
  return a === b;
}

export function truthy(v: unknown): boolean {
  return !(v === null || v === undefined || v === false || v === 0 || v === "");
}

/** Unknown bare names evaluate to their own name, so `customer.group == clubs` compares with "clubs". */
export async function evaluate(node: Node, scope: Scope): Promise<unknown> {
  switch (node.k) {
    case "lit": return node.v;
    case "id": {
      const v = await scope.lookup(node.name);
      return v === UNKNOWN ? node.name : v;
    }
    case "list": return Promise.all(node.items.map((n) => evaluate(n, scope)));
    case "range": return { range: true, from: await evaluate(node.from, scope), to: await evaluate(node.to, scope) } satisfies Range;
    case "member": {
      const obj = await evaluate(node.obj, scope);
      if (obj === null || obj === undefined) return null;
      if (isHost(obj)) return obj.get ? await obj.get(node.name) : null;
      if (typeof obj === "object") return (obj as Record<string, unknown>)[node.name] ?? null;
      return null;
    }
    case "call": {
      if (node.fn.k !== "member") throw new EvalError("Wywołać można tylko metodę obiektu, np. bookings.where(…)", node.at);
      const target = await evaluate(node.fn.obj, scope);
      if (!isHost(target) || !target.call) throw new EvalError(`„${node.fn.name}” nie jest metodą`, node.fn.at);
      return target.call(node.fn.name, await evalArgs(node.args, scope));
    }
    case "un": {
      const v = await evaluate(node.arg, scope);
      if (node.op === "not") return !truthy(v);
      if (typeof v !== "number") throw new EvalError("Minus działa tylko na liczbach", node.at);
      return -v;
    }
    case "bin": {
      if (node.op === "and") return truthy(await evaluate(node.l, scope)) && truthy(await evaluate(node.r, scope));
      if (node.op === "or") return truthy(await evaluate(node.l, scope)) || truthy(await evaluate(node.r, scope));
      return binary(node.op, await evaluate(node.l, scope), await evaluate(node.r, scope), node.at);
    }
  }
}

export async function evalArgs(args: Arg[], scope: Scope): Promise<EvalArgs> {
  const out: EvalArgs = { positional: [], named: {} };
  for (const a of args) {
    const v = await evaluate(a.value, scope);
    if (a.name) out.named[a.name] = v; else out.positional.push(v);
  }
  return out;
}

/** Every operator returns or throws; the return type makes TypeScript check that no operator is left out. */
function binary(op: Exclude<BinOp, "and" | "or">, l: unknown, r: unknown, at: number): boolean | number | string | Date | null {
  switch (op) {
    case "==": return valuesEqual(l, r);
    case "!=": return !valuesEqual(l, r);
    case "in":
      if (Array.isArray(r)) return r.some((x) => valuesEqual(l, x));
      if (isRange(r)) return num(l)! >= num(r.from)! && num(l)! <= num(r.to)!;
      throw new EvalError("Po „in” oczekiwano listy albo zakresu", at);
  }
  if (l === null || r === null || l === undefined || r === undefined) {
    if (["<", "<=", ">", ">="].includes(op)) return false;
    return null;
  }
  const a = num(l); const b = num(r);
  if (typeof a !== "number" || typeof b !== "number") {
    if (op === "+" && typeof l === "string") return l + String(r);
    throw new EvalError(`Operator „${op}” wymaga liczb, czasów albo kwot`, at);
  }
  switch (op) {
    case "<": return a < b;
    case "<=": return a <= b;
    case ">": return a > b;
    case ">=": return a >= b;
    case "+": return l instanceof Date ? new Date(a + b) : r instanceof Date ? new Date(a + b) : a + b;
    case "-": return l instanceof Date && !(r instanceof Date) ? new Date(a - b) : a - b;
    case "*": return a * b;
    case "/": if (b === 0) throw new EvalError("Dzielenie przez zero", at); return a / b;
    case "%": if (b === 0) throw new EvalError("Dzielenie przez zero", at); return a % b;
  }
}
