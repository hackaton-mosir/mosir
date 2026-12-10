/**
 * Message templates: `{{ expr | filter(arg) }}`, `{% if %} … {% elif %} … {% else %} … {% endif %}`
 * and embeds `{{ @button("Otwórz", furtka.open) }}`. No loops. Embed arguments stay unevaluated,
 * because `furtka.open` names a method to link to, not a value.
 */
import { ExprError, evaluate, shiftPositions, truthy, tryParseExpr, type Arg, type Node, type Scope } from "./expr";

export type Filter = { name: string; args: Node[]; at: number };
export type Part =
  | { k: "text"; text: string }
  | { k: "out"; expr: Node; filters: Filter[]; at: number }
  | { k: "embed"; name: string; args: Arg[]; at: number }
  | { k: "if"; branches: { cond: Node; body: Part[] }[]; otherwise: Part[]; at: number };

export class TemplateError extends Error {
  constructor(message: string, readonly at: number) { super(message); }
}

type Tag = { kind: "out" | "stmt"; body: string; at: number; bodyAt: number; end: number };

function nextTag(src: string, from: number): Tag | null {
  const out = src.indexOf("{{", from); const stmt = src.indexOf("{%", from);
  if (out < 0 && stmt < 0) return null;
  const isOut = out >= 0 && (stmt < 0 || out < stmt);
  const at = isOut ? out : stmt;
  const close = src.indexOf(isOut ? "}}" : "%}", at + 2);
  if (close < 0) throw new TemplateError(isOut ? "Niezamknięte {{" : "Niezamknięte {%", at);
  return { kind: isOut ? "out" : "stmt", body: src.slice(at + 2, close), at, bodyAt: at + 2, end: close + 2 };
}

/** Splits on `|` outside quotes and parentheses. */
function splitPipes(body: string): { text: string; offset: number }[] {
  const parts: { text: string; offset: number }[] = [];
  let depth = 0; let quote: string | null = null; let start = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "|" && depth === 0) { parts.push({ text: body.slice(start, i), offset: start }); start = i + 1; }
  }
  parts.push({ text: body.slice(start), offset: start });
  return parts;
}

/** Parses an expression found at `offset` of the template; positions in the result are template offsets. */
function expr(src: string, offset: number): Node {
  const node = tryParseExpr(src);
  if (node instanceof ExprError) throw new TemplateError(node.message, Math.max(0, offset + node.at));
  return shiftPositions(node, offset);
}

/** Arguments of `name(...)` in an embed or a filter. `at` points at the opening parenthesis. */
function callArgs(inner: string, at: number, lead: number): Arg[] {
  const call = expr(`x.f(${inner})`, at - 3);
  if (call.k !== "call") throw new TemplateError("Błędne argumenty: zamknij nawias tylko raz, na końcu", lead);
  return call.args;
}

function parseOut(tag: Tag): Part {
  const body = tag.body.trim();
  const lead = tag.bodyAt + (tag.body.length - tag.body.trimStart().length);
  if (body.startsWith("@")) {
    const m = /^@([\p{L}_][\p{L}\p{N}_]*)\s*(\(([\s\S]*)\))?\s*$/u.exec(body);
    if (!m) throw new TemplateError("Wstawka ma postać @nazwa albo @nazwa(argumenty)", lead);
    const args = m[2] ? callArgs(m[3], lead + m[0].indexOf("("), lead) : [];
    return { k: "embed", name: m[1], args, at: lead };
  }
  const [head, ...rest] = splitPipes(tag.body);
  const filters = rest.map(({ text, offset }) => {
    const at = tag.bodyAt + offset;
    const m = /^\s*([\p{L}_][\p{L}\p{N}_]*)\s*(\(([\s\S]*)\))?\s*$/u.exec(text);
    if (!m) throw new TemplateError("Filtr ma postać nazwa albo nazwa(argumenty)", at);
    const args = m[2] ? callArgs(m[3], at + text.indexOf("("), at).map((a) => a.value) : [];
    return { name: m[1], args, at };
  });
  return { k: "out", expr: expr(head.text, tag.bodyAt), filters, at: lead };
}

export function parseTemplate(src: string): Part[] {
  type Frame = { node: Extract<Part, { k: "if" }>; body: Part[] };
  const root: Part[] = [];
  const stack: Frame[] = [];
  const target = () => (stack.length ? stack[stack.length - 1].body : root);
  let pos = 0;
  for (;;) {
    const tag = nextTag(src, pos);
    const text = src.slice(pos, tag ? tag.at : src.length);
    if (text) target().push({ k: "text", text });
    if (!tag) break;
    pos = tag.end;
    if (tag.kind === "out") { target().push(parseOut(tag)); continue; }
    const m = /^\s*(if|elif|else|endif)\b([\s\S]*)$/.exec(tag.body);
    if (!m) throw new TemplateError("Znane polecenia: if, elif, else, endif (pętli nie ma)", tag.at);
    const [, word, rest] = m;
    const top = stack[stack.length - 1];
    if (word === "if") {
      const node: Frame["node"] = { k: "if", branches: [{ cond: expr(rest, tag.bodyAt + tag.body.length - rest.length), body: [] }], otherwise: [], at: tag.at };
      target().push(node);
      stack.push({ node, body: node.branches[0].body });
    } else if (!top) throw new TemplateError(`„${word}” bez wcześniejszego „if”`, tag.at);
    else if (word === "elif") {
      const branch = { cond: expr(rest, tag.bodyAt + tag.body.length - rest.length), body: [] as Part[] };
      top.node.branches.push(branch); top.body = branch.body;
    } else if (word === "else") top.body = top.node.otherwise;
    else stack.pop();
  }
  if (stack.length) throw new TemplateError("Brakuje {% endif %}", stack[stack.length - 1].node.at);
  return root;
}

/** Parses, or returns the syntax error to report. Anything else is a bug and propagates. */
export function tryParseTemplate(src: string): Part[] | TemplateError {
  try { return parseTemplate(src); } catch (e) {
    /* v8 ignore next -- only syntax errors are expected; anything else is a bug and must surface */
    if (!(e instanceof TemplateError)) throw e;
    return e;
  }
}

/** Visits every expression, filter and embed, e.g. for validation. */
export function walkTemplate(parts: Part[], visit: { expr(node: Node): void; filter(filter: Filter): void; embed(part: Extract<Part, { k: "embed" }>): void }) {
  for (const p of parts) {
    if (p.k === "out") { visit.expr(p.expr); p.filters.forEach((f) => { visit.filter(f); f.args.forEach(visit.expr); }); }
    else if (p.k === "embed") visit.embed(p);
    else if (p.k === "if") {
      for (const b of p.branches) { visit.expr(b.cond); walkTemplate(b.body, visit); }
      walkTemplate(p.otherwise, visit);
    }
  }
}

export type RenderHooks = {
  filter(name: string, value: unknown, args: unknown[]): unknown;
  embed(name: string, args: Arg[], scope: Scope): Promise<string> | string;
  show(value: unknown): string;
};

export async function renderTemplate(parts: Part[], scope: Scope, hooks: RenderHooks): Promise<string> {
  let out = "";
  for (const p of parts) {
    if (p.k === "text") out += p.text;
    else if (p.k === "out") {
      let v = await evaluate(p.expr, scope);
      for (const f of p.filters) v = hooks.filter(f.name, v, await Promise.all(f.args.map((a) => evaluate(a, scope))));
      out += hooks.show(v);
    } else if (p.k === "embed") out += await hooks.embed(p.name, p.args, scope);
    else {
      let chosen = p.otherwise;
      for (const b of p.branches) if (truthy(await evaluate(b.cond, scope))) { chosen = b.body; break; }
      out += await renderTemplate(chosen, scope, hooks);
    }
  }
  return out;
}

/** Plain strings with no `{{`/`{%` render to themselves; callers can skip parsing. */
export const isTemplated = (s: string) => s.includes("{{") || s.includes("{%");
