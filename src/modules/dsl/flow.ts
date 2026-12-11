/**
 * Flow editor for plan logic (rules and actions), n8n style: each rule is a graph
 * trigger → condition → steps, laid out on a grid. `planFlow` reads the plan text (also a broken one:
 * problems are shown on the nodes they are about), `applyFlowEdit` writes one edit back into the text,
 * keeping comments and the rest of the plan as written. Pure: the browser only renders what this returns.
 */
import { Document, isMap, isScalar, isSeq, parseDocument, type Node as YamlNode, type ParsedNode, type Scalar as YamlScalar } from "yaml";
import { ACTION, BUILTINS, DEVICE_KINDS, QUERY, SPACE, WEBHOOK, type MethodSpec, type ParamKind } from "./catalog";
import { chainOf, ExprError, tryParseExpr } from "./expr";
import { isObj, Source, type Path } from "./source";

export type FlowCategory = "trigger" | "condition" | "booking" | "device" | "message" | "data" | "control" | "integration";
export type FlowParam = { name: string; label: string; kind: ParamKind; required: boolean; value: string | null; path: Path };
export type FlowNode = {
  id: string;
  /** YAML path of the step (for the trigger and the rule condition: of the rule). */
  path: Path;
  kind: "trigger" | "condition" | "if" | "choose" | "call" | "set" | "wait";
  category: FlowCategory;
  title: string;
  subtitle: string;
  /** What the step is in the text, e.g. `sala.block`, `if`. */
  code: string;
  params: FlowParam[];
  /** Plan lines the node covers; errors on these lines belong to it (the smallest span wins). */
  lines: [number, number];
  /** Grid position: column and row. */
  col: number;
  row: number;
  /** Where "insert after" puts a new step; absent for the trigger and the rule condition. */
  list?: { path: Path; index: number };
  removable: boolean;
};
export type FlowEdge = { from: string; to: string; label?: string; dashed?: boolean };
/** A "+" placeholder: an empty list (branch or `do`) where a step can be added. */
export type FlowSlot = { id: string; list: Path; index: number; col: number; row: number };
export type FlowGraph = {
  id: string; kind: "rule" | "action"; path: Path; name: string; summary: string;
  nodes: FlowNode[]; edges: FlowEdge[]; slots: FlowSlot[]; lines: [number, number];
};
export type FlowPaletteItem = { code: string; label: string; category: FlowCategory; hint: string };
export type FlowPaletteGroup = { label: string; items: FlowPaletteItem[] };
export type PlanFlow =
  | { ok: true; flows: FlowGraph[]; palette: FlowPaletteGroup[]; messages: string[] }
  | { ok: false; line: number; column: number; message: string };

export type FlowEdit =
  | { op: "set"; path: Path; value: string | null }
  | { op: "insert"; list: Path; index: number; code: string }
  | { op: "remove"; path: Path }
  | { op: "add-rule"; name: string }
  | { op: "add-action"; name: string; label: string };

// ---------------------------------------------------------------- names

type Kind = "device" | "space" | "webhook-out" | "webhook-in" | "action" | "schedule";
type Names = { kinds: Map<string, Kind>; devices: Record<string, string>; labels: Record<string, string>; messages: string[] };

const HUMAN: Record<string, string> = {
  booking: "Rezerwacja", bookings: "Wybrane rezerwacje", customer: "Klient", ticket: "Bilet",
  admin: "Administrator", dispatcher: "Dyspozytor", facility: "Obiekt",
};
const human = (name: string) => HUMAN[name] ?? (name.charAt(0).toUpperCase() + name.slice(1)).replace(/_/g, " ");
const PARAM_LABELS: Record<string, string> = {
  refund: "Zwrot", reason: "Powód", to: "Na termin", by: "O ile", for: "Na jak długo", from: "Od", until: "Do",
  level: "Poziom", message: "Wiadomość z planu", text: "Treść",
};
const paramLabel = (name: string) => PARAM_LABELS[name] ?? name;

function namesOf(plan: Record<string, unknown>): Names {
  const kinds = new Map<string, Kind>(); const devices: Record<string, string> = {}; const labels: Record<string, string> = {};
  const each = (section: unknown, fn: (name: string, value: unknown) => void) => {
    if (isObj(section)) for (const [name, value] of Object.entries(section)) fn(name, value);
  };
  each(plan.spaces, (name, v) => { kinds.set(name, "space"); if (isObj(v) && typeof v.label === "string") labels[name] = v.label; });
  each(plan.devices, (name, v) => { kinds.set(name, "device"); devices[name] = isObj(v) ? String(v.type ?? "") : ""; });
  each(plan.webhooks, (name, v) => kinds.set(name, isObj(v) && v.receive !== undefined ? "webhook-in" : "webhook-out"));
  each(plan.actions, (name, v) => { kinds.set(name, "action"); if (isObj(v) && typeof v.label === "string") labels[name] = v.label; });
  each(plan.extra_schedules, (name, v) => { kinds.set(name, "schedule"); if (isObj(v) && typeof v.label === "string") labels[name] = v.label; });
  const messages = ["ticket", "reminder", "cancelled", ...(isObj(plan.messages) ? Object.keys(plan.messages) : [])];
  return { kinds, devices, labels, messages: [...new Set(messages)] };
}

/** Methods of a step target (`brama`, `booking`, `bookings.where(…)`), with the category its node gets. */
function methodsFor(target: string, names: Names): { methods: Record<string, MethodSpec>; category: FlowCategory; title: string } | null {
  const node = tryParseExpr(target);
  const chain = node instanceof ExprError ? null : chainOf(node);
  if (!chain) return null;
  const root = chain.root;
  if (root === "bookings" && chain.segments.length === 1 && chain.segments[0].name === "where") return { methods: QUERY.methods, category: "booking", title: human("bookings") };
  if (chain.segments.length) return null;
  const kind = names.kinds.get(root);
  if (kind === "device") {
    const spec = DEVICE_KINDS[names.devices[root] as keyof typeof DEVICE_KINDS];
    return spec ? { methods: spec.methods, category: "device", title: human(root) } : null;
  }
  if (kind === "space") return { methods: SPACE.methods, category: "booking", title: human(root) };
  if (kind === "webhook-out") return { methods: { send: WEBHOOK.send }, category: "integration", title: `Webhook ${root}` };
  if (kind === "action") return { methods: { run: ACTION.run }, category: "control", title: names.labels[root] ?? human(root) };
  if (root in BUILTINS) {
    const methods = BUILTINS[root as keyof typeof BUILTINS].methods as Record<string, MethodSpec>;
    if (!Object.keys(methods).length) return null;
    return { methods, category: root === "booking" ? "booking" : "message", title: human(root) };
  }
  return null;
}

// ---------------------------------------------------------------- triggers

const EVENT_LABELS: Record<string, string> = {
  requested: "zgłoszona", pricing: "liczenie ceny", confirmed: "potwierdzona", started: "się zaczyna", ended: "się kończy",
  cancelled: "odwołana", no_show: "nieobecność klienta", opened: "otwarto", failed: "awaria", passed: "przejście",
  rang: "dzwonek", reading: "odczyt", received: "przyszły dane",
};
const BOOKING_EVENTS: Record<string, string> = {
  requested: "Nowa rezerwacja", pricing: "Liczenie ceny", confirmed: "Rezerwacja opłacona", started: "Start rezerwacji",
  ended: "Koniec rezerwacji", cancelled: "Rezerwacja odwołana", no_show: "Klient nie przyszedł",
};
const UNITS: Record<string, string> = { m: "min", h: "h", d: "dni", s: "s" };
const DAYS: Record<string, string> = {
  day: "Codziennie", weekday: "W dni robocze", weekend: "W weekendy", monday: "W poniedziałki", tuesday: "We wtorki",
  wednesday: "W środy", thursday: "W czwartki", friday: "W piątki", saturday: "W soboty", sunday: "W niedziele",
};

/** `booking.ended` → „Rezerwacja się kończy”; `2h before booking` → „2 h przed rezerwacją”. */
export function describeTrigger(when: string, names: Pick<Names, "kinds" | "labels"> = { kinds: new Map(), labels: {} }): string {
  const text = when.trim();
  const rel = /^(\d+)(m|h|d|s)\s+(before|after)\s+booking$/.exec(text);
  if (rel) return `${rel[1]} ${UNITS[rel[2]]} ${rel[3] === "before" ? "przed rezerwacją" : "po rezerwacji"}`;
  const every = /^every\s+(\w+)\s+(\d{1,2}:\d{2})$/.exec(text);
  if (every) return `${DAYS[every[1]] ?? every[1]} o ${every[2]}`;
  const [object, event] = text.split(".");
  if (!event) return text || "Brak zdarzenia";
  if (object === "booking" && BOOKING_EVENTS[event]) return BOOKING_EVENTS[event];
  const kind = names.kinds.get(object);
  const who = kind === "webhook-in" ? `Webhook ${object}` : kind === "schedule" ? names.labels[object] ?? human(object) : human(object);
  return `${who}: ${EVENT_LABELS[event] ?? event}`;
}

// ---------------------------------------------------------------- reading

type Ctx = { src: Source; names: Names; nodes: FlowNode[]; edges: FlowEdge[]; slots: FlowSlot[]; yamlNode(path: Path): ParsedNode };
type Placed = { ends: { id: string; label?: string }[]; width: number; height: number };

const idOf = (path: Path) => path.join(".");
const str = (v: unknown) => (v === null || v === undefined ? null : typeof v === "string" ? v : JSON.stringify(v));
const short = (s: string, n = 42) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function linesOf(ctx: Ctx, path: Path): [number, number] {
  const node = ctx.yamlNode(path);
  const start = ctx.src.counter.linePos(node.range[0]).line;
  const end = ctx.src.counter.linePos(Math.max(node.range[0], node.range[1] - 1)).line;
  return [start, Math.max(start, end)];
}

function link(ctx: Ctx, from: { id: string; label?: string }[], to: string) {
  for (const end of from) ctx.edges.push({ from: end.id, to, ...(end.label ? { label: end.label } : {}) });
}

/** Lays out a list of steps left to right; branches stack downwards. Returns the open ends of the list. */
function placeList(ctx: Ctx, raw: unknown, path: Path, col: number, row: number, from: { id: string; label?: string }[]): Placed {
  const items = Array.isArray(raw) ? raw : [];
  if (!items.length) {
    const id = `slot:${idOf(path)}`;
    ctx.slots.push({ id, list: path, index: 0, col, row });
    link(ctx, from, id);
    return { ends: [], width: 1, height: 1 };
  }
  let ends = from; let c = col; let height = 1;
  items.forEach((item, i) => {
    const placed = placeStep(ctx, item, [...path, i], c, row, ends, { path, index: i + 1 });
    ends = placed.ends; c += placed.width; height = Math.max(height, placed.height);
  });
  return { ends, width: c - col, height };
}

function node(ctx: Ctx, n: Omit<FlowNode, "id" | "lines"> & { lines?: [number, number] }): FlowNode {
  const full = { id: idOf(n.path) + (n.kind === "trigger" ? ":trigger" : n.kind === "condition" ? ":if" : ""), lines: n.lines ?? linesOf(ctx, n.path), ...n };
  ctx.nodes.push(full);
  return full;
}

function placeStep(ctx: Ctx, item: unknown, path: Path, col: number, row: number, from: { id: string; label?: string }[], list: { path: Path; index: number }): Placed {
  const base = { path, col, row, list, removable: true };
  if (isObj(item) && "if" in item) {
    const n = node(ctx, { ...base, kind: "if", category: "condition", title: "Jeśli", subtitle: short(String(item.if ?? "")), code: "if",
      params: [{ name: "if", label: "Warunek", kind: "expr", required: true, value: str(item.if), path: [...path, "if"] }] });
    link(ctx, from, n.id);
    const yes = placeList(ctx, item.do, [...path, "do"], col + 1, row, [{ id: n.id, label: "tak" }]);
    const no = placeList(ctx, item.else, [...path, "else"], col + 1, row + yes.height, [{ id: n.id, label: "nie" }]);
    return { ends: [...yes.ends, ...no.ends], width: 1 + Math.max(yes.width, no.width), height: yes.height + no.height };
  }
  if (isObj(item) && Array.isArray(item.choose)) {
    const branches = item.choose as unknown[];
    const n = node(ctx, { ...base, kind: "choose", category: "condition", title: "Wybierz", subtitle: `${branches.length} gałęzi, pierwsza pasująca`, code: "choose",
      params: branches.flatMap((b, i) => (isObj(b) && "if" in b ? [{ name: `if${i}`, label: `Gałąź ${i + 1}`, kind: "expr" as const, required: true, value: str(b.if), path: [...path, "choose", i, "if"] }] : [])) });
    link(ctx, from, n.id);
    let r = row; let width = 0; const ends: Placed["ends"] = [];
    branches.forEach((b, i) => {
      const isElse = isObj(b) && "else" in b;
      const label = isElse ? "inaczej" : short(String(isObj(b) ? b.if ?? "" : ""), 24);
      const placed = placeList(ctx, isObj(b) ? (isElse ? b.else : b.do) : [], [...path, "choose", i, isElse ? "else" : "do"], col + 1, r, [{ id: n.id, label }]);
      ends.push(...placed.ends); r += placed.height; width = Math.max(width, placed.width);
    });
    return { ends, width: 1 + width, height: Math.max(1, r - row) };
  }
  if (isObj(item) && Object.keys(item).length === 1 && "set" in item) {
    const values = isObj(item.set) ? item.set : {};
    const n = node(ctx, { ...base, kind: "set", category: "data", title: "Ustaw wartość", subtitle: short(Object.entries(values).map(([k, v]) => `${k} = ${str(v)}`).join(", ")), code: "set",
      params: Object.entries(values).map(([k, v]) => ({ name: k, label: k, kind: "expr" as const, required: true, value: str(v), path: [...path, "set", k] })) });
    link(ctx, from, n.id);
    return { ends: [{ id: n.id }], width: 1, height: 1 };
  }
  if (isObj(item) && Object.keys(item).length === 1 && "wait" in item) {
    const until = isObj(item.wait) ? str(item.wait.until) : null;
    const n = node(ctx, { ...base, kind: "wait", category: "control", title: "Czekaj", subtitle: until ? `do ${short(until)}` : String(item.wait ?? ""), code: "wait",
      params: [until !== null ? { name: "until", label: "Do kiedy", kind: "expr", required: true, value: until, path: [...path, "wait", "until"] }
        : { name: "wait", label: "Jak długo (np. 5m)", kind: "expr", required: true, value: str(item.wait), path: [...path, "wait"] }] });
    link(ctx, from, n.id);
    return { ends: [{ id: n.id }], width: 1, height: 1 };
  }
  // A method: `- brama.open` or `- sala.block: { for: 30m }`.
  const key = typeof item === "string" ? item : isObj(item) && Object.keys(item).length === 1 ? Object.keys(item)[0] : "";
  const args = isObj(item) && isObj(item[key]) ? item[key] as Record<string, unknown> : {};
  const dot = key.lastIndexOf(".");
  const target = dot > 0 ? key.slice(0, dot) : key; const method = dot > 0 ? key.slice(dot + 1) : "";
  const resolved = methodsFor(target, ctx.names);
  const spec = resolved?.methods[method];
  const argPath = (name: string) => [...path, key, name];
  const params: FlowParam[] = Object.entries(spec?.params ?? {}).map(([name, p]) => ({
    name, label: paramLabel(name), kind: p.kind, required: Boolean(p.required), value: str(args[name]), path: argPath(name),
  }));
  for (const [name, v] of Object.entries(args)) if (!params.some((p) => p.name === name)) params.push({ name, label: paramLabel(name), kind: "expr", required: false, value: str(v), path: argPath(name) });
  const filled = params.filter((p) => p.value !== null).map((p) => `${p.label.toLowerCase()}: ${p.value}`);
  const n = node(ctx, { ...base, kind: "call", category: resolved?.category ?? "control",
    title: resolved && spec ? `${resolved.title}: ${spec.label}` : key || "Nieznany krok",
    subtitle: short(filled.join(" · ") || key), code: key, params });
  link(ctx, from, n.id);
  return { ends: [{ id: n.id }], width: 1, height: 1 };
}

function readFlow(ctx: Ctx, kind: "rule" | "action", path: Path, raw: Record<string, unknown>, name: string): FlowGraph {
  const first = ctx.nodes.length; const firstEdge = ctx.edges.length; const firstSlot = ctx.slots.length;
  const lines = linesOf(ctx, path);
  const doLine = isObj(raw) && "do" in raw ? ctx.src.at([...path, "do"], 0, true).line : lines[1] + 1;
  let summary: string;
  let trigger: FlowNode;
  if (kind === "rule") {
    const when = String(raw.when ?? "");
    summary = describeTrigger(when, ctx.names);
    trigger = node(ctx, { path, kind: "trigger", category: "trigger", title: summary, subtitle: when ? `when: ${when}` : "Ustaw zdarzenie", code: "when",
      col: 0, row: 0, removable: false, lines: [lines[0], Math.max(lines[0], doLine - 1)],
      params: [{ name: "name", label: "Nazwa reguły", kind: "text", required: true, value: str(raw.name), path: [...path, "name"] },
        { name: "when", label: "Kiedy (zdarzenie)", kind: "expr", required: true, value: str(raw.when), path: [...path, "when"] }] });
  } else {
    const who = String(raw.who ?? "admin");
    summary = who === "customer" ? "Przycisk w wiadomości dla klienta" : "Przycisk w panelu obiektu";
    trigger = node(ctx, { path, kind: "trigger", category: "trigger", title: String(raw.label ?? name), subtitle: summary, code: "action",
      col: 0, row: 0, removable: false, lines: [lines[0], Math.max(lines[0], doLine - 1)],
      params: [{ name: "label", label: "Napis na przycisku", kind: "text", required: true, value: str(raw.label), path: [...path, "label"] },
        { name: "who", label: "Kto klika (customer, admin, staff)", kind: "text", required: true, value: str(raw.who), path: [...path, "who"] }] });
  }
  let from: Placed["ends"] = [{ id: trigger.id }]; let col = 1;
  if (kind === "rule" && raw.if !== undefined) {
    const cond = node(ctx, { path, kind: "condition", category: "condition", title: "Jeśli", subtitle: short(String(raw.if)), code: "if", col: 1, row: 0, removable: false,
      lines: [ctx.src.at([...path, "if"]).line, ctx.src.at([...path, "if"]).line],
      params: [{ name: "if", label: "Warunek", kind: "expr", required: true, value: str(raw.if), path: [...path, "if"] }] });
    link(ctx, from, cond.id);
    from = [{ id: cond.id, label: "tak" }]; col = 2;
  }
  placeList(ctx, raw.do, [...path, "do"], col, 0, from);
  // The end of the main list always accepts one more step.
  const doList = Array.isArray(raw.do) ? raw.do : [];
  if (doList.length) {
    const tail = ctx.nodes.slice(first).filter((n) => n.list && idOf(n.list.path) === idOf([...path, "do"]));
    const last = tail[tail.length - 1]!;
    const maxCol = Math.max(...ctx.nodes.slice(first).map((n) => n.col));
    const id = `slot:${idOf([...path, "do"])}:end`;
    ctx.slots.push({ id, list: [...path, "do"], index: doList.length, col: maxCol + 1, row: last.row });
    const ends = ctx.edges.slice(firstEdge).filter((e) => !ctx.edges.slice(firstEdge).some((o) => o.from === e.to)).map((e) => e.to)
      .filter((to) => ctx.nodes.slice(first).some((n) => n.id === to));
    for (const end of [...new Set(ends)]) ctx.edges.push({ from: end, to: id, dashed: true });
  }
  return { id: idOf(path), kind, path, name, summary, nodes: ctx.nodes.slice(first), edges: ctx.edges.slice(firstEdge), slots: ctx.slots.slice(firstSlot), lines };
}

function palette(names: Names): FlowPaletteGroup[] {
  const item = (code: string, label: string, category: FlowCategory, hint = code): FlowPaletteItem => ({ code, label, category, hint });
  const groups: FlowPaletteGroup[] = [];
  const devices = [...names.kinds].filter(([, k]) => k === "device").flatMap(([name]) => {
    const spec = DEVICE_KINDS[names.devices[name] as keyof typeof DEVICE_KINDS];
    return spec ? Object.entries(spec.methods).map(([m, s]) => item(`${name}.${m}`, `${human(name)}: ${s.label}`, "device")) : [];
  });
  const spaces = [...names.kinds].filter(([, k]) => k === "space").flatMap(([name]) =>
    Object.entries(SPACE.methods).map(([m, s]) => item(`${name}.${m}`, `${names.labels[name] ?? human(name)}: ${s.label}`, "booking")));
  groups.push({ label: "Rezerwacje", items: [
    ...Object.entries(BUILTINS.booking.methods).map(([m, s]) => item(`booking.${m}`, `Rezerwacja: ${s.label}`, "booking")),
    ...Object.entries(QUERY.methods).map(([m, s]) => item(`bookings.where(date = today).${m}`, `Wybrane rezerwacje: ${s.label}`, "booking", `bookings.where(…).${m}`)),
    ...spaces,
  ] });
  if (devices.length) groups.push({ label: "Urządzenia", items: devices });
  groups.push({ label: "Wiadomości", items: [
    item("customer.notify", "Klient: wyślij e-mail", "message"), item("ticket.resend", "Bilet: wyślij ponownie", "message"),
    item("ticket.revoke", "Bilet: unieważnij", "message"), item("admin.notify", "Administrator: e-mail", "message"),
    item("dispatcher.notify", "Dyspozytor: e-mail", "message"), item("dispatcher.alert", "Dyspozytor: alert w panelu", "message"),
  ] });
  const integrations = [...names.kinds].filter(([, k]) => k === "webhook-out").map(([name]) => item(`${name}.send`, `Webhook ${name}: wyślij`, "integration"));
  const actions = [...names.kinds].filter(([, k]) => k === "action").map(([name]) => item(`${name}.run`, `${names.labels[name] ?? human(name)}: uruchom`, "control"));
  if (integrations.length || actions.length) groups.push({ label: "Integracje i akcje", items: [...integrations, ...actions] });
  groups.push({ label: "Sterowanie", items: [
    item("if", "Jeśli … to … inaczej", "condition"), item("choose", "Wybierz pierwszą pasującą gałąź", "condition"),
    item("wait", "Czekaj", "control"), item("set", "Ustaw wartość (cena, kod biletu, notatka)", "data"),
  ] });
  return groups;
}

export function planFlow(yaml: string): PlanFlow {
  const src = new Source(yaml);
  const yamlError = src.doc.errors[0];
  if (yamlError) {
    const pos = src.counter.linePos(yamlError.pos[0]);
    return { ok: false, line: pos.line, column: pos.col, message: "Plan ma błąd składni YAML. Popraw go w widoku YAML." };
  }
  const plan = src.doc.toJS() as unknown;
  if (plan !== null && plan !== undefined && !isObj(plan)) return { ok: false, line: 1, column: 1, message: "Plan musi być mapą sekcji (spaces, devices, rules…)." };
  const raw = (plan ?? {}) as Record<string, unknown>;
  const names = namesOf(raw);
  const ctx: Ctx = { src, names, nodes: [], edges: [], slots: [],
    // Every path read here exists in the parsed text, so its node has a range.
    yamlNode: (path) => src.doc.getIn(path, true) as ParsedNode,
  };
  const flows: FlowGraph[] = [];
  (Array.isArray(raw.rules) ? raw.rules : []).forEach((rule, i) => {
    if (isObj(rule)) flows.push(readFlow(ctx, "rule", ["rules", i], rule, String(rule.name ?? `Reguła ${i + 1}`)));
  });
  if (isObj(raw.actions)) for (const [name, action] of Object.entries(raw.actions)) {
    if (isObj(action)) flows.push(readFlow(ctx, "action", ["actions", name], action, String(action.label ?? name)));
  }
  return { ok: true, flows, palette: palette(names), messages: names.messages };
}

// ---------------------------------------------------------------- writing

/** New step for a palette code; required arguments start empty, so the check marks them on the node. */
function newStep(doc: Document, code: string): YamlNode {
  if (code === "if") return doc.createNode({ if: "true", do: [] });
  if (code === "choose") return doc.createNode({ choose: [{ if: "true", do: [] }, { else: [] }] });
  if (code === "wait") return doc.createNode({ wait: "5m" });
  if (code === "set") return doc.createNode({ set: { "booking.note": "\"\"" } });
  const dot = code.lastIndexOf(".");
  const target = code.slice(0, dot); const method = code.slice(dot + 1);
  const resolved = methodsFor(target, namesOf(doc.toJS() as Record<string, unknown>));
  const required = Object.entries(resolved?.methods[method]?.params ?? {}).filter(([, p]) => p.required).map(([name]) => name);
  if (!required.length) return doc.createNode(code);
  const args = doc.createNode(Object.fromEntries(required.map((name) => [name, ""])));
  if (isMap(args)) args.flow = true;
  return doc.createNode({ [code]: args });
}

function ensureSeq(doc: Document, path: Path) {
  const existing = doc.getIn(path, true);
  // `else: []` becomes a block list once it has steps.
  if (isSeq(existing)) { existing.flow = false; return existing; }
  const seq = doc.createNode([]);
  doc.setIn(path, seq);
  return seq;
}

/** A plain step `- brama.open` becomes `- brama.open: { … }` once it gets an argument. */
function promoteStep(doc: Document, path: Path) {
  // Argument paths are [..., stepIndex, "target.method", arg].
  if (path.length < 3) return;
  const stepPath = path.slice(0, -2); const key = String(path[path.length - 2]);
  const step = doc.getIn(stepPath, true);
  if (isScalar(step) && step.value === key) {
    const args = doc.createNode({}); if (isMap(args)) args.flow = true;
    doc.setIn(stepPath, doc.createNode({ [key]: args }));
  } else if (isMap(step)) {
    const args = step.get(key, true);
    if (!isMap(args)) { const fresh = doc.createNode({}); if (isMap(fresh)) fresh.flow = true; step.set(key, fresh); }
  }
}

function uniqueName(existing: Set<string>, base: string) {
  let name = base; let i = 2;
  while (existing.has(name)) name = `${base}_${i++}`;
  return name;
}

/** The smallest part of the original text that contains the edit: a step or rule item, a list, or a section. */
function anchorOf(edit: FlowEdit, original: Document): Path {
  const exists = (path: Path) => path.length > 0 && original.hasIn(path);
  const upToItem = (path: Path) => { const i = path.findLastIndex((seg) => typeof seg === "number"); return i >= 0 ? path.slice(0, i + 1) : path.slice(0, 2); };
  let candidates: Path[];
  switch (edit.op) {
    case "set": candidates = [upToItem(edit.path), edit.path.slice(0, 1)]; break;
    case "insert": candidates = [edit.list, upToItem(edit.list.slice(0, -1)), edit.list.slice(0, 1)]; break;
    case "remove": candidates = [edit.path.slice(0, -1), edit.path.slice(0, 1)]; break;
    case "add-rule": candidates = [["rules"]]; break;
    case "add-action": candidates = [["actions"]]; break;
  }
  return candidates.find(exists) ?? [];
}

/**
 * Writes only the anchor back: the rest of the plan keeps its exact text (spacing, `[a, b]`, long lines),
 * so an edit in the flow view shows up as a small, readable change in the YAML view.
 */
function splice(text: string, original: Document, edited: Document, anchor: Path): string {
  for (let path = anchor; path.length; path = path.slice(0, -1)) {
    const before = original.getIn(path, true) as ParsedNode;
    const after = edited.getIn(path, true) as YamlNode | undefined;
    if (after === undefined) continue;
    const part = new Document(); part.contents = after;
    const lineStart = text.lastIndexOf("\n", before.range[0] - 1) + 1;
    const lead = text.slice(lineStart, before.range[0]);
    const rendered = part.toString({ lineWidth: 0 }).replace(/\n+$/, "");
    // A block written after `key: ` on the same line is not YAML; rewrite the enclosing item instead.
    const block = (isMap(after) || isSeq(after)) && !after.flow && after.items.length > 0;
    if (block && !/^[\s-]*$/.test(lead)) continue;
    const indent = " ".repeat(lead.length);
    // Block nodes end after their newline (and the next line's indent); keep that whitespace as it was.
    const tail = /\s*$/.exec(text.slice(before.range[0], before.range[1]))![0];
    return text.slice(0, before.range[0]) + rendered.replace(/\n(?=.)/g, `\n${indent}`) + tail + text.slice(before.range[1]);
  }
  return edited.toString({ lineWidth: 0 });
}

export function applyFlowEdit(yaml: string, edit: FlowEdit): string {
  const original = parseDocument(yaml);
  if (original.errors.length) throw new Error("Plan ma błąd składni YAML; edytuj go w widoku YAML.");
  const doc = parseDocument(yaml);
  switch (edit.op) {
    case "set": {
      if (edit.value === null || edit.value.trim() === "") { doc.deleteIn(edit.path); break; }
      promoteStep(doc, edit.path);
      const value = edit.value.trim();
      const scalar = doc.createNode(/^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value === "true" || value === "false" ? value === "true" : value);
      doc.setIn(edit.path, scalar);
      break;
    }
    case "insert": {
      const seq = ensureSeq(doc, edit.list);
      seq.items.splice(Math.max(0, Math.min(edit.index, seq.items.length)), 0, newStep(doc, edit.code));
      break;
    }
    case "remove": doc.deleteIn(edit.path); break;
    case "add-rule": {
      const rules = ensureSeq(doc, ["rules"]);
      rules.items.push(doc.createNode({ name: edit.name, when: "booking.confirmed", do: [] }));
      break;
    }
    case "add-action": {
      const actions = doc.getIn(["actions"]);
      const taken = new Set(isMap(actions) ? actions.items.map((p) => String((p.key as YamlScalar).value)) : []);
      const slug = edit.name.toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
      doc.setIn(["actions", uniqueName(taken, slug || "akcja")], doc.createNode({ label: edit.label, who: "admin", do: [] }));
      break;
    }
  }
  return splice(yaml, original, doc, anchorOf(edit, original));
}
