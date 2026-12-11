/**
 * Block editor for plan logic (rules and actions), Scratch style.
 * `planBlocks` turns plan text into Blockly block definitions, a toolbox and a workspace;
 * `applyBlocks` writes a workspace back into the plan text. The rest of the plan stays as written.
 * Pure: the browser only renders what this returns.
 */
import { QUERY, type MethodSpec, type Param } from "./catalog";
import { ExprError, chainOf, tryParseExpr, type Arg, type Node } from "./expr";
import { Source, isObj, type Path } from "./source";
import { CMP, blockDefs, toolbox } from "./blocks-defs";
import { NO_NAME, input, link, methodsOf, namesOf, type BlockPlan, type BlockState, type Names, type Used } from "./blocks-names";

export { applyBlocks, blockIssues, type AppliedBlocks, type BlockOwner } from "./blocks-write";
export type { BlockDef, BlockIssue, BlockPlan, BlockState, Toolbox, ToolboxItem, Workspace } from "./blocks-names";

// ---------------------------------------------------------------- plan text → blocks

/** A part of the plan that has no block form; the plan has to be fixed in text first. */
class NoBlock extends Error {
  constructor(message: string, readonly path: Path) { super(message); }
}


function reader(names: Names, used: Used) {
  let seq = 0;
  const id = () => `b${++seq}`;
  const block = (type: string, fields: Record<string, string> = {}, inputs: Record<string, { block?: BlockState } | undefined> = {}): BlockState => {
    const ins = Object.fromEntries(Object.entries(inputs).filter(([, v]) => v?.block)) as BlockState["inputs"];
    return { type, id: id(), ...(Object.keys(fields).length ? { fields } : {}), ...(ins && Object.keys(ins).length ? { inputs: ins } : {}) };
  };

  const expr = (node: Node): BlockState => {
    const chain = chainOf(node);
    if (chain && chain.segments.every((s) => !s.args)) {
      const path = [chain.root, ...chain.segments.map((s) => s.name)].join(".");
      used.refs.add(path);
      return block("e_ref", { PATH: path });
    }
    const [where, result] = chain?.segments ?? [];
    if (chain?.root === "bookings" && where?.name === "where" && where.args && chain.segments.length <= 2 && !result?.args) {
      if (result) used.bulk.add(result.name);
      return block("e_where", { PROP: result?.name ?? "LIST" }, { FILTERS: link(args(where.args)) });
    }
    switch (node.k) {
      case "lit":
        if (node.raw !== undefined) return block("e_num", { VALUE: node.raw });
        if (typeof node.v === "string") return block("e_text", { VALUE: node.v });
        return block("e_const", { VALUE: String(node.v) });
      case "list": return block("e_list", {}, { ITEMS: link(node.items.map((n) => block("e_item", {}, { VALUE: input(expr(n)) }))) });
      case "un": return block(node.op === "not" ? "e_not" : "e_neg", {}, { ARG: input(expr(node.arg)) });
      case "range": return block("e_range", {}, { FROM: input(expr(node.from)), TO: input(expr(node.to)) });
      case "bin": {
        const type = node.op === "and" || node.op === "or" ? "e_logic" : CMP.some(([, op]) => op === node.op) ? "e_cmp" : "e_math";
        return block(type, { OP: node.op }, { L: input(expr(node.l)), R: input(expr(node.r)) });
      }
      case "member": return block("e_member", { NAME: node.name }, { OBJ: input(expr(node.obj)) });
      case "call": return block("e_call", {}, { FN: input(expr(node.fn)), ARGS: link(args(node.args)) });
      /* v8 ignore next -- names are chains and handled above */
      case "id": return block("e_ref", { PATH: node.name });
    }
  };
  const args = (list: Arg[]): BlockState[] => list.map((a) => {
    if (a.name) used.params.add(a.name);
    return block("a_expr", { NAME: a.name ?? NO_NAME }, { VALUE: input(expr(a.value)) });
  });

  /** An expression written in the plan; empty means a missing value the compiler will report. */
  const exprAt = (value: unknown, path: Path): BlockState | undefined => {
    if (value === null || value === undefined || value === "") return undefined;
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") throw new NoBlock("Tu powinno być wyrażenie, a jest lista albo mapa.", path);
    const node = tryParseExpr(String(value));
    if (node instanceof ExprError) throw new NoBlock(`Wyrażenie: ${node.message}.`, path);
    return expr(node);
  };

  const params = (value: unknown, path: Path, spec: Record<string, Param> | null): BlockState[] => {
    if (value === null || value === undefined) return [];
    if (!isObj(value)) throw new NoBlock("Argumenty kroku zapisuje się jako mapę, np. { reason: Sprzątanie }.", path);
    return Object.entries(value).map(([name, v]) => {
      used.params.add(name);
      const kind = spec?.[name]?.kind;
      if (v === null || v === undefined) return block("a_expr", { NAME: name });
      const text = () => block("a_text", { NAME: name, TEXT: String(v) });
      if (kind === "text" || kind === "message") return text();
      if (kind === undefined && typeof v === "string" && tryParseExpr(v) instanceof ExprError) return text();
      return block("a_expr", { NAME: name }, { VALUE: input(exprAt(v, [...path, name])) });
    });
  };

  const steps = (raw: unknown, path: Path): BlockState[] => {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw)) throw new NoBlock("do: lista kroków (każdy zaczyna się od „- ”).", path);
    return raw.flatMap((item, i) => step(item, [...path, i]));
  };

  const step = (item: unknown, path: Path): BlockState[] => {
    if (typeof item === "string") return [call(item, null, path)];
    if (!isObj(item)) throw new NoBlock("Krok: metoda (np. furtka.open), set, if, choose albo wait.", path);
    const keys = Object.keys(item);
    if ("if" in item) {
      const extra = keys.find((k) => !["if", "do", "else"].includes(k));
      if (extra) throw new NoBlock(`Krok if nie ma opcji „${extra}”.`, [...path, extra]);
      return [block("s_if", {}, { COND: input(exprAt(item.if, [...path, "if"])), DO: link(steps(item.do, [...path, "do"])), ELSE: link(steps(item.else, [...path, "else"])) })];
    }
    if (keys.length !== 1) throw new NoBlock("Krok ma jedną nazwę, np. „- furtka.open” albo „- hala.block: { … }”.", path);
    const [key] = keys; const value = item[key];
    if (key === "set") {
      if (!isObj(value)) throw new NoBlock("set: { price: price * 1.2 }.", [...path, "set"]);
      return Object.entries(value).map(([target, v]) => { used.sets.add(target); return block("s_set", { TARGET: target }, { VALUE: input(exprAt(v, [...path, "set", target])) }); });
    }
    if (key === "choose") {
      if (!Array.isArray(value)) throw new NoBlock("choose: lista gałęzi { if: …, do: […] }.", [...path, "choose"]);
      let otherwise: BlockState[] = [];
      const branches = value.flatMap((b, i) => {
        const bp = [...path, "choose", i];
        if (isObj(b) && Object.keys(b).length === 1 && "else" in b) { otherwise = steps(b.else, [...bp, "else"]); return []; }
        if (!isObj(b) || Object.keys(b).some((k) => k !== "if" && k !== "do")) throw new NoBlock("Gałąź: { if: warunek, do: [kroki] }.", bp);
        return [block("s_branch", {}, { COND: input(exprAt(b.if, [...bp, "if"])), DO: link(steps(b.do, [...bp, "do"])) })];
      });
      return [block("s_choose", {}, { BRANCHES: link(branches), ELSE: link(otherwise) })];
    }
    if (key === "wait") {
      if (isObj(value)) {
        if (Object.keys(value).length !== 1 || !("until" in value)) throw new NoBlock("wait: np. 5m albo { until: wyrażenie }.", [...path, "wait"]);
        return [block("s_wait_until", {}, { UNTIL: input(exprAt(value.until, [...path, "wait", "until"])) })];
      }
      return [block("s_wait", { DURATION: String(value ?? "") })];
    }
    return [call(key, value, [...path, key])];
  };

  const call = (key: string, value: unknown, path: Path): BlockState => {
    const node = tryParseExpr(key);
    const chain = node instanceof ExprError ? null : chainOf(node);
    const last = chain?.segments[chain.segments.length - 1];
    if (!chain || !last || last.args) throw new NoBlock("Krok to obiekt.metoda, np. furtka.open albo booking.cancel: { refund: 100% }.", path);
    const [where] = chain.segments;
    if (chain.root === "bookings" && chain.segments.length === 2 && where.name === "where" && where.args) {
      used.bulk.add(last.name);
      const spec = (QUERY.methods as Record<string, MethodSpec>)[last.name]?.params ?? null;
      return block("s_bulk", { METHOD: last.name }, { FILTERS: link(args(where.args)), ARGS: link(params(value, path, spec)) });
    }
    if (chain.segments.length !== 1) throw new NoBlock(`„${key}”: krok wywołuje metodę jednego obiektu, np. furtka.open.`, path);
    const methods = used.methods.get(chain.root) ?? new Set<string>();
    used.methods.set(chain.root, methods.add(last.name));
    const spec = methodsOf(names, chain.root)?.[last.name]?.params ?? null;
    return block(`c_${chain.root}`, { METHOD: last.name }, { ARGS: link(params(value, path, spec)) });
  };

  const rule = (raw: unknown, path: Path): BlockState => {
    if (!isObj(raw)) throw new NoBlock("Reguła: { name, when, if?, do }.", path);
    const extra = Object.keys(raw).find((k) => !["name", "when", "if", "do"].includes(k));
    if (extra) throw new NoBlock(`Reguła nie ma opcji „${extra}”.`, [...path, extra]);
    const name = String(raw.name ?? "");
    const when = String(raw.when ?? "").trim();
    const rest = { IF: input(exprAt(raw.if, [...path, "if"])), DO: link(steps(raw.do, [...path, "do"])) };
    let m = /^every (\w+) (\d{2}):(\d{2})$/.exec(when);
    if (m) { used.days.add(m[1]); return block("r_every", { NAME: name, DAY: m[1], TIME: `${m[2]}:${m[3]}` }, rest); }
    m = /^(\S+) (before|after) booking$/.exec(when);
    if (m) return block("r_relative", { NAME: name, AMOUNT: m[1], DIR: m[2] }, rest);
    used.triggers.add(when);
    return block("r_event", { NAME: name, WHEN: when }, rest);
  };

  const action = (name: string, raw: unknown, path: Path): BlockState => {
    if (!isObj(raw)) throw new NoBlock("Akcja: { label: …, who: customer|admin|staff, do: [...] }.", path);
    const extra = Object.keys(raw).find((k) => !["label", "who", "ask", "do"].includes(k));
    if (extra) throw new NoBlock(`Akcja nie ma opcji „${extra}”.`, [...path, extra]);
    if (raw.ask !== undefined && !isObj(raw.ask)) throw new NoBlock("ask: mapa pole → { type, label }.", [...path, "ask"]);
    const ask = Object.entries(isObj(raw.ask) ? raw.ask : {}).map(([field, spec]) => {
      if (!isObj(spec) || Object.keys(spec).some((k) => !["type", "label", "options"].includes(k)) || (spec.options !== undefined && !Array.isArray(spec.options))) {
        throw new NoBlock("Pole formularza: { type, label, options? }.", [...path, "ask", field]);
      }
      used.asks.add(String(spec.type ?? ""));
      return block("a_ask", { NAME: field, TYPE: String(spec.type ?? ""), LABEL: String(spec.label ?? ""), OPTIONS: Array.isArray(spec.options) ? spec.options.join(", ") : "" });
    });
    return block("r_action", { NAME: name, LABEL: String(raw.label ?? ""), WHO: String(raw.who ?? "admin") }, { ASK: link(ask), DO: link(steps(raw.do, [...path, "do"])) });
  };

  return { rule, action };
}

/** Block editor for a plan, or the place in the text that must be fixed first. */
export function planBlocks(text: string): BlockPlan {
  const src = new Source(text);
  const syntax = src.doc.errors[0];
  if (syntax) {
    const pos = src.counter.linePos(syntax.pos[0]);
    return { ok: false, line: pos.line, column: pos.col, message: `Błąd składni YAML: ${syntax.message.split("\n")[0]}` };
  }
  const root = (src.doc.toJS() ?? {}) as unknown;
  if (!isObj(root)) return { ok: false, line: 1, column: 1, message: "Plan musi być mapą sekcji (spaces, devices, rules, …)." };
  const names = namesOf(root);
  const used: Used = { refs: new Set(), triggers: new Set(), days: new Set(), methods: new Map(), params: new Set(), sets: new Set(), bulk: new Set(), asks: new Set() };
  const read = reader(names, used);
  const top: BlockState[] = [];
  try {
    if (root.rules !== undefined && root.rules !== null && !Array.isArray(root.rules)) throw new NoBlock("rules: lista reguł, każda zaczyna się od „- name: …”.", ["rules"]);
    (Array.isArray(root.rules) ? root.rules : []).forEach((r, i) => top.push(read.rule(r, ["rules", i])));
    if (root.actions !== undefined && root.actions !== null && !isObj(root.actions)) throw new NoBlock("actions: mapa nazwa → akcja.", ["actions"]);
    for (const [name, a] of Object.entries(isObj(root.actions) ? root.actions : {})) top.push(read.action(name, a, ["actions", name]));
  } catch (e) {
    /* v8 ignore next -- anything but a known gap is a bug and must surface */
    if (!(e instanceof NoBlock)) throw e;
    const pos = src.at(e.path);
    return { ok: false, line: pos.line, column: pos.column, message: `${e.message} Tego nie da się pokazać jako bloki; popraw w YAML.` };
  }
  top.forEach((b, i) => { b.x = 24; b.y = 24 + i * 260; });
  return { ok: true, defs: blockDefs(names, used), toolbox: toolbox(names), workspace: { blocks: { languageVersion: 0, blocks: top } } };
}
