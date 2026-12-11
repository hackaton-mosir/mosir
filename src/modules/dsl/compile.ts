/**
 * Validates a facility plan and compiles it into a `DslModel`.
 * Every problem is reported with a line and column; nothing is executed here.
 */
import { BUILTINS, DECISION_TRIGGERS, DEVICE_KINDS, SCHEDULE } from "./catalog";
import type { ActionSpec, CompileResult, DslError, DslModel, MessageSpec, RuleSpec, Trigger } from "./model";
import { createChecks } from "./checks";
import { compileSections } from "./sections";
import { NAME, Source, WEEKDAYS, isObj, parseDuration, type Ctx, type Path, type Unit } from "./source";

export { parseCurl, parseDuration } from "./source";

const SECTIONS = ["spaces", "devices", "payment", "extra_schedules", "extra_fields", "webhooks", "actions", "rules", "messages"];
const CMS_SECTIONS: Record<string, string> = {
  dsl: "Plan nie ma wersji języka.",
  facility: "Nazwa, adres i opis obiektu są w CMS-ie, nie w planie.",
  id: "Identyfikator obiektu nadaje CMS.", name: "Nazwa obiektu jest w CMS-ie.", slug: "Adres obiektu nadaje CMS.",
  settings: "Ustawienia (ceny, godziny, blokady) są w CMS-ie. Własne pola deklaruj w extra_fields.",
};

export type CompileOptions = {
  /** Secret names set in the CMS for the facility; with it, every `secrets.x` without a value is a warning. */
  secrets?: readonly string[];
};

export function compileDsl(text: string, options: CompileOptions = {}): CompileResult {
  const errors: DslError[] = [];
  const warnings: DslError[] = [];
  const src = new Source(text);
  const error = (path: Path, message: string, offset = 0, key = false) => errors.push({ ...src.at(path, offset, key), message, severity: "error" });
  const warn = (path: Path, message: string, offset = 0, key = false) => warnings.push({ ...src.at(path, offset, key), message, severity: "warning" });

  for (const e of src.doc.errors) {
    const pos = src.counter.linePos(e.pos[0]);
    errors.push({ line: pos.line, column: pos.col, message: `Błąd składni YAML: ${e.message.split("\n")[0]}`, severity: "error" });
  }
  if (errors.length) return { ok: false, errors, warnings };
  const root = src.doc.toJS() as unknown;
  if (!isObj(root)) { error([], "Plan musi być mapą sekcji (spaces, devices, rules, …)."); return { ok: false, errors, warnings }; }

  for (const key of Object.keys(root)) {
    if (CMS_SECTIONS[key]) error([key], CMS_SECTIONS[key], 0, true);
    else if (!SECTIONS.includes(key)) error([key], `Nieznana sekcja „${key}”. Dostępne: ${SECTIONS.join(", ")}.`, 0, true);
  }

  const u: Unit = {
    src, root, errors, error, warn, kinds: new Map(), devices: {}, deviceOwner: new Map(), webhooks: {}, actionsIn: {}, messageNames: new Set(),
    ...(options.secrets ? { knownSecrets: new Set(options.secrets) } : {}),
    unknownKeys: (obj, allowed, path) => {
      for (const key of Object.keys(obj)) if (!allowed.includes(key)) error([...path, key], `Nieznana opcja „${key}”. Dostępne: ${allowed.join(", ")}.`, 0, true);
    },
  };
  const { spaces, schedules, fields, payment, messagesIn, pendingOnError, pendingTemplates, askSpec } = compileSections(u);
  const { ctxFor, bookingRoots, checkExpr, checkText, checkWebhooks, parseSteps } = createChecks(u);
  // Before any step: `send` checks what the request reads against the place it is called from.
  checkWebhooks(pendingTemplates);
  const { kinds, devices, webhooks, unknownKeys, actionsIn } = u;

  // ------------------------------------------------------------ actions
  const actions: Record<string, ActionSpec> = {};
  for (const [name, raw] of Object.entries(actionsIn)) {
    const path = ["actions", name];
    if (!isObj(raw)) { error(path, "Akcja: { label: …, who: customer|admin|staff, do: [...] }."); continue; }
    unknownKeys(raw, ["label", "who", "ask", "do"], path);
    const who = raw.who ?? "admin";
    if (!["customer", "admin", "staff"].includes(String(who))) error([...path, "who"], "who: customer (link w wiadomości), admin albo staff (przycisk w panelu).");
    if (typeof raw.label !== "string") error(path, "Akcja potrzebuje label (napis na przycisku).", 0, true);
    const ask = askSpec(raw.ask, [...path, "ask"]);
    if (who === "customer" && Object.keys(ask).length) error([...path, "ask"], "Akcje klienta nie mają formularza.", 0, true);
    const ctx = ctxFor("action", [...(who === "customer" ? bookingRoots : []), ...(Object.keys(ask).length ? ["input"] : [])], { customer: who === "customer", inputs: new Set(Object.keys(ask)) });
    actions[name] = { label: String(raw.label ?? name), who: who as ActionSpec["who"], ask, steps: parseSteps(raw.do, [...path, "do"], ctx) };
    if (!actions[name].steps.length && !errors.some((e) => e.line === src.at(path).line)) error(path, "Akcja potrzebuje kroków w do.", 0, true);
  }

  // Steps may call actions and other webhooks, so they are checked once every name is known.
  for (const { name, spec, raw } of pendingOnError) spec.onError = parseSteps(raw, ["webhooks", name, "on_error"], ctxFor("webhook.error", ["error"]));

  // ------------------------------------------------------------ rules
  const rules: RuleSpec[] = [];
  if (root.rules !== undefined && !Array.isArray(root.rules)) error(["rules"], "rules: lista reguł, każda zaczyna się od „- name: …”.");
  (Array.isArray(root.rules) ? root.rules : []).forEach((raw, i) => {
    const path = ["rules", i];
    if (!isObj(raw)) { error(path, "Reguła: { name, when, if?, do }."); return; }
    unknownKeys(raw, ["name", "when", "if", "do"], path);
    if (typeof raw.name !== "string" || !raw.name.trim()) error(path, "Reguła potrzebuje name: zdania opisującego skutek.");
    const trigger = parseTrigger(raw.when, [...path, "when"]);
    if (!trigger) return;
    const { trig, ctx } = trigger;
    const cond = raw.if === undefined ? undefined : checkExpr(raw.if, [...path, "if"], ctx) ?? undefined;
    if (!Array.isArray(raw.do) || !raw.do.length) { error(raw.do === undefined ? path : [...path, "do"], "Reguła potrzebuje kroków w do (lista, każdy krok od „- ”)."); return; }
    rules.push({ name: String(raw.name ?? `Reguła ${i + 1}`), line: src.at(path).line, when: String(raw.when), trigger: trig, ...(cond ? { if: cond } : {}), steps: parseSteps(raw.do, [...path, "do"], ctx) });
  });

  function parseTrigger(value: unknown, path: Path): { trig: Trigger; ctx: Ctx } | null {
    const text = String(value ?? "").trim();
    if (!text) { error(path.slice(0, -1), "Reguła potrzebuje when."); return null; }
    let m = /^every (\w+) (\d{2}):(\d{2})$/.exec(text);
    if (m) {
      if (!WEEKDAYS[m[1]] || Number(m[2]) > 23 || Number(m[3]) > 59) { error(path, "every: np. every day 06:30, every monday 08:00."); return null; }
      return { trig: { k: "every", days: WEEKDAYS[m[1]], time: `${m[2]}:${m[3]}` }, ctx: ctxFor("every") };
    }
    m = /^(\S+) (before|after) booking$/.exec(text);
    if (m) {
      const ms = parseDuration(m[1]);
      if (ms === null) { error(path, "Czas względem rezerwacji: np. 2h before booking, 15m after booking."); return null; }
      return { trig: { k: "relative", ms, dir: m[2] as "before" }, ctx: ctxFor("relative", bookingRoots) };
    }
    m = /^([a-z_][a-z0-9_]*)\.([a-z_]+)$/.exec(text);
    if (!m) { error(path, "when: obiekt.zdarzenie (np. booking.ended), 2h before booking albo every day 06:30."); return null; }
    const [, object, event] = m;
    const kind = kinds.get(object);
    const bad = (events: readonly string[]) => { error(path, `„${object}” nie ma zdarzenia „${event}” (są: ${events.join(", ")}).`); return null; };
    if (object === "booking") {
      if (!(BUILTINS.booking.events as readonly string[]).includes(event)) return bad(BUILTINS.booking.events);
      const trig = `booking.${event}`;
      const decision = DECISION_TRIGGERS.includes(trig);
      const roots = event === "pricing" ? ["booking", "customer", "price"] : event === "requested" ? ["booking", "customer"] : bookingRoots;
      return { trig: { k: "event", object, event }, ctx: ctxFor(trig, roots, { decision }) };
    }
    if (kind === "device") {
      const events = DEVICE_KINDS[devices[object]?.type ?? "lock"].events;
      if (!(events as readonly string[]).includes(event)) return bad(events);
      return { trig: { k: "event", object, event }, ctx: ctxFor("device", ["event"]) };
    }
    if (kind === "schedule") {
      if (!SCHEDULE.events.includes(event)) return bad(SCHEDULE.events);
      return { trig: { k: "event", object, event }, ctx: ctxFor("schedule", ["event"]) };
    }
    if (kind === "webhook") {
      if (webhooks[object]?.dir !== "in") { error(path, `Webhook „${object}” jest wychodzący; reaguje się na webhooki z receive.`); return null; }
      if (event !== "received") return bad(["received"]);
      return { trig: { k: "event", object, event }, ctx: ctxFor("webhook", ["event"]) };
    }
    error(path, kind ? `„${object}” nie ma zdarzeń.` : `Nieznana nazwa „${object}”.`);
    return null;
  }

  // ------------------------------------------------------------ messages
  const messages: Record<string, MessageSpec> = {};
  const messageCtx = ctxFor("message", bookingRoots);
  for (const [name, raw] of Object.entries(messagesIn)) {
    const path = ["messages", name];
    if (!NAME.test(name)) error(path, "Nazwa wiadomości: małe litery, cyfry i _.", 0, true);
    const spec = typeof raw === "string" ? { body: raw } : isObj(raw) ? raw : null;
    if (!spec || typeof spec.body !== "string") { error(path, "Wiadomość: tekst albo { subject: …, body: | … }."); continue; }
    if (isObj(raw)) unknownKeys(raw, ["subject", "body"], path);
    const bodyPath = typeof raw === "string" ? path : [...path, "body"];
    const body = checkText(spec.body, bodyPath, messageCtx, true);
    const subject = spec.subject === undefined ? undefined : checkText(spec.subject, [...path, "subject"], messageCtx, false);
    if (body !== null) messages[name] = { body, ...(subject ? { subject } : {}) };
  }

  const sorted = (list: DslError[]) => list.sort((a, b) => a.line - b.line || a.column - b.column);
  if (errors.length) return { ok: false, errors: sorted(errors), warnings: sorted(warnings) };
  const model: DslModel = { spaces, devices, payment, schedules, fields, webhooks, actions, rules, messages };
  return { ok: true, model, warnings: sorted(warnings) };
}
