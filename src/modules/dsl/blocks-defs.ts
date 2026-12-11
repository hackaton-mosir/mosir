/** Blockly definitions and the toolbox for one plan: dropdowns list the plan's own names and everything it already uses. */
import { ACTION, ASK_TYPES, BUILTINS, CUSTOMER_GROUPS, DEVICE_KINDS, QUERY, SETTABLE, SPACE, WEBHOOK, type DeviceKind, type MethodSpec } from "./catalog";
import type { BinOp } from "./expr";
import { COLOR, NO_NAME, link, methodsOf, type BlockDef, type Names, type Toolbox, type ToolboxItem, type Used } from "./blocks-names";

// ---------------------------------------------------------------- labels

const BOOKING_EVENTS: Record<string, string> = {
  requested: "rezerwacja zgłoszona", pricing: "liczenie ceny", confirmed: "rezerwacja potwierdzona", started: "rezerwacja się zaczyna",
  ended: "rezerwacja się kończy", cancelled: "rezerwacja odwołana", no_show: "klient nie przyszedł",
};
type DeviceEvent = (typeof DEVICE_KINDS)[DeviceKind]["events"][number];
type DeviceProp = (typeof DEVICE_KINDS)[DeviceKind]["props"][number];
const DEVICE_EVENTS = { opened: "otwarto", failed: "awaria", passed: "ktoś przeszedł", rang: "dzwonek", reading: "nowy odczyt" } satisfies Record<DeviceEvent, string>;
const DAYS: Record<string, string> = {
  day: "dzień", weekday: "dzień roboczy", weekend: "dzień weekendu", monday: "poniedziałek", tuesday: "wtorek", wednesday: "środę",
  thursday: "czwartek", friday: "piątek", saturday: "sobotę", sunday: "niedzielę",
};
const PROPS: Record<string, string> = {
  "booking.start": "początek", "booking.end": "koniec", "booking.date": "dzień", "booking.week": "tydzień", "booking.weekday": "dzień tygodnia",
  "booking.starts_in": "zaczyna się za", "booking.part": "część obiektu", "booking.price": "cena", "booking.recurring": "seria",
  "booking.status": "status", "booking.cancel_reason": "powód odwołania", "booking.answers": "odpowiedzi z formularza", "booking.note": "notatka",
  "booking.space": "przestrzeń", "customer.name": "imię i nazwisko", "customer.email": "e-mail", "customer.group": "grupa",
  "customer.no_shows": "nieobecności", "ticket.code": "kod", "ticket.valid_from": "ważny od", "ticket.valid_to": "ważny do",
  "facility.name": "nazwa", "facility.address": "adres",
};
const ROOTS: Record<string, string> = {
  booking: "rezerwacja", customer: "klient", ticket: "bilet", admin: "administrator", dispatcher: "dyspozytor", facility: "obiekt",
  now: "teraz", today: "dziś", sunset: "zachód słońca", price: "cena",
};
const GROUPS: Record<string, string> = { residents: "mieszkańcy", clubs: "kluby", organizers: "organizatorzy", schools: "szkoły" };
const OBJECT_PROPS: Record<DeviceProp | "is_booked" | "next_booking_in" | "active" | "covers_booking" | "next_start", string> = {
  is_open: "otwarte", is_on: "włączone", value: "odczyt", is_booked: "zajęta teraz", next_booking_in: "następna rezerwacja za",
  active: "trwa", covers_booking: "obejmuje rezerwację", next_start: "następny początek",
};
const PARAMS: Record<string, string> = {
  reason: "powód", refund: "zwrot", for: "na czas", from: "od", until: "do", to: "na", by: "o", level: "poziom", message: "wiadomość",
  text: "treść", space: "przestrzeń", part: "część", customer: "klient", group: "grupa", status: "status", date: "dzień", week: "tydzień",
};
const ASK_LABELS: Record<string, string> = { number: "liczba", text: "tekst", toggle: "tak/nie", date: "data", datetime: "data i godzina", select: "wybór" };
export const CMP: [string, BinOp][] = [["=", "=="], ["≠", "!="], ["<", "<"], ["≤", "<="], [">", ">"], ["≥", ">="], ["jest w", "in"]];
const MATH: [string, BinOp][] = [["+", "+"], ["−", "-"], ["×", "*"], ["÷", "/"], ["reszta z dzielenia", "%"]];
const LOGIC: [string, BinOp][] = [["i", "and"], ["lub", "or"]];
const WHERE_RESULT: [string, string][] = [["liczba", "count"], ["czy są", "any"], ["pierwsza", "first"], ["(wszystkie)", "LIST"]];

// ---------------------------------------------------------------- definitions and toolbox

type Option = [string, string];
const options = (known: Option[], extra: Iterable<string>): Option[] => {
  const out = [...known];
  for (const v of extra) if (!out.some(([, value]) => value === v)) out.push([v || "(puste)", v]);
  return out.length ? out : [["—", "—"]];
};
const field = (name: string, text = "") => ({ type: "field_input", name, text });
const dropdown = (name: string, opts: Option[]) => ({ type: "field_dropdown", name, options: opts });
const value = (name: string) => ({ type: "input_value", name });
const statement = (name: string, check: string) => ({ type: "input_statement", name, check });
const stepShape = { previousStatement: "step", nextStatement: "step" };

function triggerOptions(names: Names, used: Used): Option[] {
  const out: Option[] = Object.entries(BOOKING_EVENTS).map(([e, label]) => [label, `booking.${e}`]);
  for (const [n, label] of names.schedules) out.push([`${label}: zaczyna się`, `${n}.started`], [`${label}: kończy się`, `${n}.ended`]);
  for (const [n, type] of names.devices) if (type) for (const e of DEVICE_KINDS[type].events) out.push([`${n}: ${DEVICE_EVENTS[e]}`, `${n}.${e}`]);
  for (const n of names.hooksIn.keys()) out.push([`przyszedł webhook ${n}`, `${n}.received`]);
  return options(out, used.triggers);
}

function refOptions(names: Names, used: Used): Option[] {
  const out: Option[] = [];
  for (const [n, label] of names.fields) out.push([`${label}`, n]);
  for (const [n, label] of names.schedules) for (const p of ["active", "covers_booking", "next_start"] as const) out.push([`${label}: ${OBJECT_PROPS[p]}`, `${n}.${p}`]);
  for (const [n, type] of names.devices) if (type) for (const p of DEVICE_KINDS[type].props) out.push([`${n}: ${OBJECT_PROPS[p]}`, `${n}.${p}`]);
  for (const n of names.spaces) for (const p of SPACE.props) out.push([`${n}: ${OBJECT_PROPS[p as keyof typeof OBJECT_PROPS]}`, `${n}.${p}`]);
  for (const [n, fields] of [...names.hooksIn, ...names.hooksOut]) for (const f of fields) out.push([`${n}: ${f}`, `${n}.${f}`]);
  for (const [path, label] of Object.entries(PROPS)) out.push([`${ROOTS[path.split(".")[0]]}: ${label}`, path]);
  for (const r of ["now", "today", "sunset", "price"]) out.push([ROOTS[r], r]);
  for (const g of CUSTOMER_GROUPS) out.push([GROUPS[g], g]);
  for (const [, a] of names.actions) for (const [f, label] of a.ask) out.push([`formularz: ${label}`, `input.${f}`]);
  return options(out, used.refs);
}

/** Label and methods of a step target, for its block and toolbox entries. */
function targets(names: Names, used: Used) {
  const out = new Map<string, { label: string; colour: string; methods: Record<string, MethodSpec> }>();
  for (const [n] of names.devices) out.set(n, { label: n, colour: COLOR.device, methods: methodsOf(names, n) ?? {} });
  for (const n of names.spaces) out.set(n, { label: n, colour: COLOR.space, methods: SPACE.methods });
  for (const [n, a] of names.actions) out.set(n, { label: `akcja „${a.label}”`, colour: COLOR.run, methods: { run: ACTION.run } });
  for (const n of names.hooksOut.keys()) out.set(n, { label: `webhook ${n}`, colour: COLOR.run, methods: { send: WEBHOOK.send } });
  for (const n of ["booking", "ticket", "customer", "admin", "dispatcher"] as const) {
    out.set(n, { label: ROOTS[n], colour: n === "booking" || n === "ticket" ? COLOR.booking : COLOR.notify, methods: BUILTINS[n].methods as Record<string, MethodSpec> });
  }
  for (const n of used.methods.keys()) if (!out.has(n)) out.set(n, { label: n, colour: COLOR.control, methods: {} });
  return out;
}

export function blockDefs(names: Names, used: Used): BlockDef[] {
  const params = options(Object.entries(PARAMS).map(([k, label]) => [label, k] as Option).concat([["(bez nazwy)", NO_NAME]]), used.params);
  const rule = (type: string, colour: string, when: unknown[], whenMsg: string): BlockDef => ({
    type, colour, tooltip: "Reguła: kiedy, opcjonalny warunek i kroki.",
    message0: "reguła %1", args0: [field("NAME", "Nowa reguła")],
    message1: whenMsg, args1: when,
    message2: "jeśli %1", args2: [value("IF")],
    message3: "wykonaj %1", args3: [statement("DO", "step")],
  });
  const defs: BlockDef[] = [
    rule("r_event", COLOR.rule, [dropdown("WHEN", triggerOptions(names, used))], "gdy %1"),
    rule("r_relative", COLOR.rule, [field("AMOUNT", "2h"), dropdown("DIR", [["przed", "before"], ["po", "after"]])], "%1 %2 rezerwacją"),
    rule("r_every", COLOR.rule, [dropdown("DAY", options(Object.entries(DAYS).map(([k, l]) => [l, k] as Option), used.days)), field("TIME", "06:30")], "co %1 o %2"),
    {
      type: "r_action", colour: COLOR.action, tooltip: "Akcja: przycisk w panelu albo link dla klienta.",
      message0: "akcja %1 przycisk %2", args0: [field("NAME", "nowa_akcja"), field("LABEL", "Nowa akcja")],
      message1: "dla %1", args1: [dropdown("WHO", [["administratora", "admin"], ["obsługi", "staff"], ["klienta", "customer"]])],
      message2: "formularz %1", args2: [statement("ASK", "ask")],
      message3: "wykonaj %1", args3: [statement("DO", "step")],
    },
    {
      type: "a_ask", colour: COLOR.arg, previousStatement: "ask", nextStatement: "ask", inputsInline: true,
      message0: "pole %1 %2 %3", args0: [field("NAME", "pole"), dropdown("TYPE", options(ASK_TYPES.map((t) => [ASK_LABELS[t], t] as Option), used.asks)), field("LABEL", "Etykieta")],
      message1: "opcje %1", args1: [field("OPTIONS")],
    },
    { type: "a_expr", colour: COLOR.arg, previousStatement: "arg", nextStatement: "arg", inputsInline: true, message0: "%1 = %2", args0: [dropdown("NAME", params), value("VALUE")] },
    { type: "a_text", colour: COLOR.arg, previousStatement: "arg", nextStatement: "arg", message0: "%1 = %2", args0: [dropdown("NAME", params), field("TEXT")] },
    {
      type: "s_bulk", colour: COLOR.booking, ...stepShape, tooltip: "Ta sama operacja na wielu rezerwacjach.",
      message0: "rezerwacje gdzie %1", args0: [statement("FILTERS", "arg")],
      message1: "→ %1", args1: [dropdown("METHOD", options(Object.entries(QUERY.methods).map(([k, m]) => [m.label, k] as Option), used.bulk))],
      message2: "%1", args2: [statement("ARGS", "arg")],
    },
    { type: "s_set", colour: COLOR.control, ...stepShape, inputsInline: true, message0: "ustaw %1 na %2", args0: [dropdown("TARGET", options(Object.entries(SETTABLE).map(([k, s]) => [s.label, k] as Option), used.sets)), value("VALUE")] },
    { type: "s_if", colour: COLOR.cond, ...stepShape, message0: "jeśli %1", args0: [value("COND")], message1: "to %1", args1: [statement("DO", "step")], message2: "w przeciwnym razie %1", args2: [statement("ELSE", "step")] },
    { type: "s_choose", colour: COLOR.cond, ...stepShape, message0: "pierwszy pasujący %1", args0: [statement("BRANCHES", "branch")], message1: "w przeciwnym razie %1", args1: [statement("ELSE", "step")] },
    { type: "s_branch", colour: COLOR.cond, previousStatement: "branch", nextStatement: "branch", message0: "gdy %1", args0: [value("COND")], message1: "to %1", args1: [statement("DO", "step")] },
    { type: "s_wait", colour: COLOR.control, ...stepShape, message0: "czekaj %1", args0: [field("DURATION", "5m")] },
    { type: "s_wait_until", colour: COLOR.control, ...stepShape, message0: "czekaj do %1", args0: [value("UNTIL")] },
    { type: "e_ref", colour: COLOR.value, output: null, message0: "%1", args0: [dropdown("PATH", refOptions(names, used))] },
    { type: "e_num", colour: COLOR.value, output: null, message0: "%1", args0: [field("VALUE", "0")], tooltip: "Liczba, czas (30m, 2h), kwota (20zł) albo procent (50%)." },
    { type: "e_text", colour: COLOR.value, output: null, message0: "„%1”", args0: [field("VALUE")] },
    { type: "e_const", colour: COLOR.value, output: null, message0: "%1", args0: [dropdown("VALUE", [["prawda", "true"], ["fałsz", "false"], ["brak", "null"]])] },
    { type: "e_cmp", colour: COLOR.cond, output: null, inputsInline: true, message0: "%1 %2 %3", args0: [value("L"), dropdown("OP", CMP), value("R")] },
    { type: "e_logic", colour: COLOR.cond, output: null, inputsInline: true, message0: "%1 %2 %3", args0: [value("L"), dropdown("OP", LOGIC), value("R")] },
    { type: "e_not", colour: COLOR.cond, output: null, message0: "nie %1", args0: [value("ARG")] },
    { type: "e_math", colour: COLOR.math, output: null, inputsInline: true, message0: "%1 %2 %3", args0: [value("L"), dropdown("OP", MATH), value("R")] },
    { type: "e_neg", colour: COLOR.math, output: null, message0: "minus %1", args0: [value("ARG")] },
    { type: "e_range", colour: COLOR.math, output: null, inputsInline: true, message0: "od %1 do %2", args0: [value("FROM"), value("TO")] },
    { type: "e_where", colour: COLOR.booking, output: null, message0: "rezerwacje gdzie %1", args0: [statement("FILTERS", "arg")], message1: "%1", args1: [dropdown("PROP", WHERE_RESULT)] },
    { type: "e_list", colour: COLOR.value, output: null, message0: "lista %1", args0: [statement("ITEMS", "item")] },
    { type: "e_item", colour: COLOR.value, previousStatement: "item", nextStatement: "item", message0: "%1", args0: [value("VALUE")] },
    { type: "e_member", colour: COLOR.value, output: null, inputsInline: true, message0: "%1 . %2", args0: [value("OBJ"), field("NAME", "pole")] },
    { type: "e_call", colour: COLOR.value, output: null, message0: "%1 ( %2 )", args0: [value("FN"), statement("ARGS", "arg")] },
  ];
  for (const [name, t] of targets(names, used)) {
    const known = Object.entries(t.methods).map(([k, m]) => [m.label, k] as Option);
    defs.push({
      type: `c_${name}`, colour: t.colour, ...stepShape,
      message0: `${t.label}: %1`, args0: [dropdown("METHOD", options(known, used.methods.get(name) ?? []))],
      message1: "%1", args1: [statement("ARGS", "arg")],
    });
  }
  return defs;
}

const argItems = (spec: MethodSpec) => link(Object.entries(spec.params).map(([name, p]) => ({ type: p.kind === "expr" ? "a_expr" : "a_text", fields: { NAME: name } })));

export function toolbox(names: Names): Toolbox {
  const methodBlocks = (target: string, methods: Record<string, MethodSpec>): ToolboxItem[] =>
    Object.entries(methods).map(([m, spec]) => ({ kind: "block", type: `c_${target}`, fields: { METHOD: m }, ...(Object.keys(spec.params).length ? { inputs: { ARGS: argItems(spec)! } } : {}) }));
  const b = (type: string, fields?: Record<string, string>): ToolboxItem => ({ kind: "block", type, ...(fields ? { fields } : {}) });
  const cat = (name: string, colour: string, contents: ToolboxItem[]) => ({ kind: "category" as const, name, colour, contents });
  const devices = [...names.devices].flatMap(([n, type]) => (type ? methodBlocks(n, DEVICE_KINDS[type].methods) : []));
  const runs = [...[...names.actions.keys()].flatMap((n) => methodBlocks(n, { run: ACTION.run })), ...[...names.hooksOut.keys()].flatMap((n) => methodBlocks(n, { send: WEBHOOK.send }))];
  return {
    kind: "categoryToolbox",
    contents: [
      cat("Reguły i akcje", COLOR.rule, [b("r_event"), b("r_relative"), b("r_every"), b("r_action"), b("a_ask")]),
      cat("Warunki", COLOR.cond, [b("e_cmp"), b("e_logic", { OP: "and" }), b("e_logic", { OP: "or" }), b("e_not"), b("e_const")]),
      cat("Wartości", COLOR.value, [b("e_ref"), b("e_num"), b("e_text"), b("e_math"), b("e_range"), b("e_where"), b("e_list"), b("e_item"), b("e_member"), b("e_call")]),
      cat("Urządzenia", COLOR.device, devices),
      cat("Rezerwacje", COLOR.booking, [
        ...methodBlocks("booking", BUILTINS.booking.methods), ...methodBlocks("ticket", BUILTINS.ticket.methods),
        ...Object.entries(QUERY.methods).map(([m, spec]): ToolboxItem => ({ kind: "block", type: "s_bulk", fields: { METHOD: m }, inputs: { FILTERS: link([{ type: "a_expr", fields: { NAME: "space" } }, { type: "a_expr", fields: { NAME: "date" } }])!, ...(Object.keys(spec.params).length ? { ARGS: argItems(spec)! } : {}) } })),
      ]),
      cat("Powiadomienia", COLOR.notify, [
        { kind: "block", type: "c_customer", fields: { METHOD: "notify" }, inputs: { ARGS: link([{ type: "a_text", fields: { NAME: "message" } }])! } },
        { kind: "block", type: "c_customer", fields: { METHOD: "notify" }, inputs: { ARGS: link([{ type: "a_text", fields: { NAME: "text" } }])! } },
        ...methodBlocks("admin", BUILTINS.admin.methods), ...methodBlocks("dispatcher", BUILTINS.dispatcher.methods),
      ]),
      cat("Przestrzenie", COLOR.space, names.spaces.flatMap((n) => methodBlocks(n, SPACE.methods))),
      ...(runs.length ? [cat("Akcje i webhooki", COLOR.run, runs)] : []),
      cat("Sterowanie", COLOR.control, [b("s_if"), b("s_choose"), b("s_branch"), b("s_wait"), b("s_wait_until"), b("s_set")]),
      cat("Argumenty", COLOR.arg, [b("a_expr"), b("a_text")]),
    ].filter((c) => c.contents.length),
  };
}
