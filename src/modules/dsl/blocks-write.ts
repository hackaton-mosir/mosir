/** Blocks → plan text: rules and actions are rewritten, every other section keeps its text and comments. */
import { isMap, parseDocument, type Document, type Scalar, type YAMLMap } from "yaml";
import { printExpr, type Arg, type BinOp, type Node } from "./expr";
import type { DslError } from "./model";
import { Source, type Path } from "./source";
import { NO_NAME, type BlockIssue, type BlockState, type Workspace } from "./blocks-names";

export type BlockOwner = { blockId: string; line: number; column: number; depth: number };
export type AppliedBlocks = { yaml: string; issues: BlockIssue[]; owners: BlockOwner[]; spans: { from: number; to: number }[] };

const chainNode = (path: string): Node => path.split(".").reduce<Node | null>((obj, name) => (obj ? { k: "member", obj, name, at: 0 } : { k: "id", name, at: 0 }), null)!;
/** Stands for an empty slot: never valid, so the plan cannot be published until it is filled. */
const HOLE: Node = { k: "id", name: "?", at: 0 };

function writer(doc: Document) {
  const issues: BlockIssue[] = [];
  const owned: { blockId: string; path: Path }[] = [];
  const issue = (blockId: string | undefined, message: string, severity: BlockIssue["severity"] = "error") => { if (blockId) issues.push({ blockId, message, severity }); };
  const chainOfBlocks = (first: BlockState | undefined): BlockState[] => { const out: BlockState[] = []; for (let b = first; b; b = b.next?.block) out.push(b); return out; };
  const f = (b: BlockState, name: string) => b.fields?.[name] ?? "";
  const sub = (b: BlockState, name: string) => b.inputs?.[name]?.block;

  const node = (b: BlockState | undefined, owner: BlockState, what: string): Node => {
    if (!b) { issue(owner.id, `Uzupełnij puste pole: ${what}.`); return HOLE; }
    const kid = (name: string, label: string) => node(sub(b, name), b, label);
    const op = f(b, "OP") as BinOp;
    switch (b.type) {
      case "e_num":
        if (f(b, "VALUE").trim()) return { k: "lit", v: 0, raw: f(b, "VALUE").trim(), at: 0 };
        issue(b.id, "Wpisz liczbę, czas (30m) albo kwotę (20zł).");
        return HOLE;
      case "e_text": return { k: "lit", v: f(b, "VALUE"), at: 0 };
      case "e_const": return { k: "lit", v: 0, raw: f(b, "VALUE"), at: 0 };
      case "e_ref": return chainNode(f(b, "PATH"));
      case "e_cmp": case "e_logic": case "e_math": return { k: "bin", op, l: kid("L", "lewa strona"), r: kid("R", "prawa strona"), at: 0 };
      case "e_not": return { k: "un", op: "not", arg: kid("ARG", "warunek"), at: 0 };
      case "e_neg": return { k: "un", op: "-", arg: kid("ARG", "wartość"), at: 0 };
      case "e_range": return { k: "range", from: kid("FROM", "od"), to: kid("TO", "do"), at: 0 };
      case "e_member": return { k: "member", obj: kid("OBJ", "obiekt"), name: f(b, "NAME"), at: 0 };
      case "e_call": return { k: "call", fn: kid("FN", "funkcja"), args: argNodes(sub(b, "ARGS")), at: 0 };
      case "e_list": return { k: "list", items: chainOfBlocks(sub(b, "ITEMS")).map((i) => node(sub(i, "VALUE"), i, "element listy")), at: 0 };
      case "e_where": {
        const where: Node = { k: "call", fn: chainNode("bookings.where"), args: argNodes(sub(b, "FILTERS")), at: 0 };
        return f(b, "PROP") === "LIST" ? where : { k: "member", obj: where, name: f(b, "PROP"), at: 0 };
      }
    }
    issue(b.id, "Ten blok nie jest wartością."); return HOLE;
  };
  const argNodes = (first: BlockState | undefined): Arg[] => chainOfBlocks(first).map((a) => {
    const name = f(a, "NAME");
    const v = a.type === "a_text" ? { k: "lit" as const, v: f(a, "TEXT"), at: 0 } : node(sub(a, "VALUE"), a, `wartość „${name}”`);
    return name && name !== NO_NAME ? { name, value: v } : { value: v };
  });
  const text = (b: BlockState | undefined, owner: BlockState, what: string) => printExpr(node(b, owner, what));
  /** Numbers and yes/no stay YAML scalars of their own type, like a person would write them. */
  const scalar = (source: string): unknown => (/^-?\d+(\.\d+)?$/.test(source) ? Number(source) : source === "true" || source === "false" ? source === "true" : source);
  const flow = (obj: Record<string, unknown>) => { const m = doc.createNode(obj) as YAMLMap; m.flow = true; return m; };

  const steps = (first: BlockState | undefined, path: Path): unknown[] => chainOfBlocks(first).map((b, i) => step(b, [...path, i]));
  const step = (b: BlockState, path: Path): unknown => {
    if (b.id) owned.push({ blockId: b.id, path });
    switch (b.type) {
      case "s_set": return { set: flow({ [f(b, "TARGET")]: scalar(text(sub(b, "VALUE"), b, "nowa wartość")) }) };
      case "s_wait": return { wait: f(b, "DURATION") };
      case "s_wait_until": return { wait: flow({ until: scalar(text(sub(b, "UNTIL"), b, "do kiedy")) }) };
      case "s_if": {
        const otherwise = steps(sub(b, "ELSE"), [...path, "else"]);
        return { if: scalar(text(sub(b, "COND"), b, "warunek")), do: steps(sub(b, "DO"), [...path, "do"]), ...(otherwise.length ? { else: otherwise } : {}) };
      }
      case "s_choose": {
        const branches: unknown[] = chainOfBlocks(sub(b, "BRANCHES")).map((br, j) => {
          const bp = [...path, "choose", j];
          if (br.id) owned.push({ blockId: br.id, path: bp });
          return { if: scalar(text(sub(br, "COND"), br, "warunek")), do: steps(sub(br, "DO"), [...bp, "do"]) };
        });
        const otherwise = steps(sub(b, "ELSE"), [...path, "choose", branches.length, "else"]);
        return { choose: otherwise.length ? [...branches, { else: otherwise }] : branches };
      }
      case "s_bulk": {
        const where = printExpr({ k: "call", fn: chainNode("bookings.where"), args: argNodes(sub(b, "FILTERS")), at: 0 });
        return call(`${where}.${f(b, "METHOD")}`, b, path);
      }
    }
    if (b.type.startsWith("c_")) return call(`${b.type.slice(2)}.${f(b, "METHOD")}`, b, path);
    issue(b.id, "Ten blok nie jest krokiem."); return "?";
  };
  const call = (key: string, b: BlockState, path: Path): unknown => {
    const args: Record<string, unknown> = {};
    for (const a of chainOfBlocks(sub(b, "ARGS"))) {
      const name = f(a, "NAME");
      if (!name || name === NO_NAME) { issue(a.id, "Argument kroku musi mieć nazwę."); continue; }
      if (name in args) { issue(a.id, `Argument „${name}” jest już podany.`); continue; }
      if (a.id) owned.push({ blockId: a.id, path: [...path, key, name] });
      const valueBlock = sub(a, "VALUE");
      // An empty argument stays empty in the text, where the compiler reports it as missing.
      if (a.type === "a_expr" && !valueBlock) { issue(a.id, `Uzupełnij argument „${name}”.`); args[name] = null; continue; }
      args[name] = a.type === "a_text" ? f(a, "TEXT") : scalar(text(valueBlock, a, `wartość „${name}”`));
    }
    return Object.keys(args).length ? { [key]: flow(args) } : key;
  };

  const rule = (b: BlockState, i: number): Record<string, unknown> => {
    const path = ["rules", i];
    if (b.id) owned.push({ blockId: b.id, path });
    const when = b.type === "r_every" ? `every ${f(b, "DAY")} ${f(b, "TIME")}` : b.type === "r_relative" ? `${f(b, "AMOUNT")} ${f(b, "DIR")} booking` : f(b, "WHEN");
    const cond = sub(b, "IF");
    return { name: f(b, "NAME"), when, ...(cond ? { if: scalar(text(cond, b, "warunek")) } : {}), do: steps(sub(b, "DO"), [...path, "do"]) };
  };
  const action = (b: BlockState): [string, Record<string, unknown>] => {
    const name = f(b, "NAME");
    const path = ["actions", name];
    if (b.id) owned.push({ blockId: b.id, path });
    const ask: Record<string, unknown> = {};
    for (const a of chainOfBlocks(sub(b, "ASK"))) {
      const options = f(a, "OPTIONS").split(",").map((o) => o.trim()).filter(Boolean);
      ask[f(a, "NAME")] = flow({ type: f(a, "TYPE"), ...(f(a, "LABEL") ? { label: f(a, "LABEL") } : {}), ...(options.length ? { options } : {}) });
      if (a.id) owned.push({ blockId: a.id, path: [...path, "ask", f(a, "NAME")] });
    }
    // An empty label is a missing one: the compiler must still ask for it.
    return [name, { ...(f(b, "LABEL") ? { label: f(b, "LABEL") } : {}), who: f(b, "WHO"), ...(Object.keys(ask).length ? { ask } : {}), do: steps(sub(b, "DO"), [...path, "do"]) }];
  };
  return { issues, owned, issue, rule, action };
}

/** Writes the rules and actions of a workspace into the plan; other sections keep their text and comments. */
export function applyBlocks(text: string, workspace: Workspace): AppliedBlocks {
  const doc = parseDocument(text, { uniqueKeys: false });
  if (doc.errors.length) throw new Error("applyBlocks needs a plan without YAML syntax errors");
  if (!isMap(doc.contents)) doc.contents = doc.createNode({}) as never;
  const w = writer(doc);
  const rules: unknown[] = []; const actions: Record<string, unknown> = {};
  for (const b of workspace.blocks.blocks) {
    if (b.type === "r_event" || b.type === "r_relative" || b.type === "r_every") rules.push(w.rule(b, rules.length));
    else if (b.type === "r_action") {
      const [name, a] = w.action(b);
      if (name in actions) w.issue(b.id, `Akcja „${name}” już istnieje; nazwy akcji muszą być unikalne.`);
      else actions[name] = a;
    } else w.issue(b.id, "Blok nie jest podpięty pod regułę ani akcję, więc nie trafi do planu.", "warning");
  }
  if (rules.length) doc.set("rules", doc.createNode(rules)); else doc.delete("rules");
  if (Object.keys(actions).length) doc.set("actions", doc.createNode(actions)); else doc.delete("actions");
  const yaml = doc.toString({ lineWidth: 0 });

  const src = new Source(yaml);
  // In text order; a child starting where its parent does comes after it (stable sort).
  const owners = w.owned.map(({ blockId, path }) => ({ blockId, ...src.at(path), depth: path.length })).sort((a, b) => a.line - b.line || a.column - b.column);
  // The writer always leaves a map of sections with plain keys.
  const starts = (src.doc.contents as YAMLMap<Scalar>).items.map((p) => ({ key: String(p.key.value), line: src.counter.linePos(p.key.range![0]).line }));
  const spans = starts.flatMap((s, i) => (s.key === "rules" || s.key === "actions" ? [{ from: s.line, to: (starts[i + 1]?.line ?? Infinity) - 1 }] : []));
  return { yaml, issues: w.issues, owners, spans };
}

/**
 * Puts compiler errors on the blocks they are about: the last block that starts at or before the error,
 * so `{ refund: 100%, reason: … }` on one line still tells the two arguments apart.
 */
export function blockIssues(applied: AppliedBlocks, errors: Pick<DslError, "line" | "column" | "message" | "severity">[]): BlockIssue[] {
  const out = [...applied.issues];
  for (const e of errors) {
    const span = applied.spans.find((s) => e.line >= s.from && e.line <= s.to);
    if (!span) continue;
    const before = (o: BlockOwner) => o.line >= span.from && (o.line < e.line || (o.line === e.line && o.column <= e.column));
    const best = applied.owners.filter(before).at(-1);
    if (best) out.push({ blockId: best.blockId, message: e.message, severity: e.severity });
  }
  return out;
}
