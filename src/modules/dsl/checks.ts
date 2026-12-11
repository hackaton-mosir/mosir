/** Checks for expressions, templates, embeds and steps. Each knows which names its context allows. */
import {
  ACTION, BUILTINS, DEVICE_KINDS, EMBEDS, FILTERS, QUERY, SCHEDULE, SETTABLE, SPACE, WEBHOOK, type Builtin, type MethodSpec,
} from "./catalog";
import { ExprError, chainOf, chainsIn, tryParseExpr, type Chain, type Node } from "./expr";
import type { Step } from "./model";
import { TemplateError, isTemplated, tryParseTemplate, walkTemplate } from "./template";
import { NAME, capital, describe, isObj, parseDuration, type Ctx, type Path, type Unit } from "./source";
import type { PendingWebhook } from "./sections";

export function createChecks(u: Unit) {
  const { src, errors, error, warn, unknownKeys, kinds, devices, deviceOwner, webhooks, actionsIn, messageNames, knownSecrets } = u;
  /** Each missing secret is reported once, at its first use. */
  const missingReported = new Set<string>();
  // ------------------------------------------------------------ expression checks
  const always = new Set<string>([...kinds.keys(), "now", "today", "sunset", "facility", "bookings", "admin", "dispatcher"]);
  const bookingRoots = ["booking", "customer", "ticket"];
  const ctxFor = (trigger: string, extra: string[] = [], opts: Partial<Ctx> = {}): Ctx =>
    ({ trigger, roots: new Set([...always, ...extra]), decision: false, customer: false, inputs: new Set(), ...opts });

  const checkChain = (chain: Chain, ctx: Ctx, path: Path, base: number, key: boolean): void => {
    const here = (at: number, message: string) => error(path, message, base + at, key);
    const { root: name, segments } = chain;
    const kind = kinds.get(name);
    if (!kind && !(name in BUILTINS)) {
      if (segments.length) here(chain.at, `Nieznana nazwa „${name}”.`);
      return; // bare unknown names are symbols: residents, sat, clubs
    }
    if (!ctx.roots.has(name)) {
      here(chain.at, name === "secrets" ? "secrets.* można używać tylko w definicji webhooka." : `„${name}” nie istnieje w tym miejscu (${describe(ctx.trigger)}).`);
      return;
    }
    const first = segments[0];
    if (name === "secrets") {
      if (!first) here(chain.at, "Podaj nazwę sekretu: secrets.nazwa.");
      else if (first.args || segments.length > 1) here(first.at, "Sekret to jedna wartość: secrets.nazwa, bez metod i właściwości.");
      else if (!NAME.test(first.name)) here(first.at, `Nazwa sekretu „${first.name}”: małe litery, cyfry i _.`);
      else if (knownSecrets && !knownSecrets.has(first.name) && !missingReported.has(first.name)) {
        missingReported.add(first.name);
        warn(path, `Sekret „${first.name}” nie jest ustawiony w CMS-ie (Plan obiektu → Integracje). Bez niego webhook się nie wyśle.`, base + first.at, key);
      }
      return;
    }
    if (name === "input" && first && !ctx.inputs.has(first.name)) here(first.at, `Akcja nie ma pola „${first.name}” w ask.`);
    if (!first) return;
    const prop = (allowed: readonly string[], what: string) => {
      if (first.args) here(first.at, `„${first.name}” nie jest metodą ${what}. Metody wywołuje się jako krok w do.`);
      else if (!allowed.includes("*") && !allowed.includes(first.name)) here(first.at, `${capital(what)} „${name}” nie ma właściwości „${first.name}”${allowed.length ? ` (są: ${allowed.join(", ")})` : ""}.`);
    };
    switch (kind) {
      case "device": prop(DEVICE_KINDS[devices[name]?.type ?? "lock"].props, "urządzenia"); return;
      case "space": prop(SPACE.props, "przestrzeni"); return;
      case "schedule": prop(SCHEDULE.props, "grafiku"); return;
      case "field": here(first.at, `Pole „${name}” to wartość, nie obiekt.`); return;
      case "action": here(first.at, `Akcja „${name}” nie ma właściwości. Uruchomisz ją krokiem ${name}.run.`); return;
      case "webhook": {
        const wh = webhooks[name];
        const known = wh ? Object.keys(wh.dir === "in" ? wh.fields : wh.response) : [];
        prop(known, "webhooka"); return;
      }
    }
    if (name === "bookings") {
      if (first.name !== "where" || !first.args) { here(first.at, "Rezerwacje wybiera się filtrem: bookings.where(space = …, date = …)."); return; }
      for (const a of first.args) if (!a.name || !QUERY.filters.includes(a.name)) here(a.value.at, `Filtr: ${QUERY.filters.join(", ")} (zapis nazwa = wartość).`);
      const second = segments[1];
      if (second && (second.args || !QUERY.props.includes(second.name))) here(second.at, `Na wyniku filtra: ${QUERY.props.join(", ")}.`);
      return;
    }
    prop(BUILTINS[name as Builtin].props, "obiektu");
  };

  const checkExpr = (value: unknown, path: Path, ctx: Ctx, key = false): string | null => {
    if (value === null || value === undefined || (typeof value === "string" && !value.trim())) { error(path, "Brakuje wyrażenia.", 0, key); return null; }
    const source = String(value);
    const node = tryParseExpr(source);
    if (node instanceof ExprError) { error(path, `Wyrażenie: ${node.message}.`, node.at, key); return null; }
    for (const chain of chainsIn(node)) checkChain(chain, ctx, path, 0, key);
    return source;
  };

  /** Text with {{ }} and {% %}: every name, filter and embed must exist where the text is used. */
  const checkText = (value: unknown, path: Path, ctx: Ctx, customerFacing: boolean, base = 0): string | null => {
    if (value === null || value === undefined) { error(path, "Brakuje tekstu."); return null; }
    const source = String(value);
    if (!isTemplated(source)) return source;
    const parts = tryParseTemplate(source);
    if (parts instanceof TemplateError) { error(path, `Szablon: ${parts.message}.`, base + parts.at); return null; }
    walkTemplate(parts, {
      expr: (node) => { for (const chain of chainsIn(node)) checkChain(chain, ctx, path, base, false); },
      filter: (f) => { if (!FILTERS.includes(f.name)) error(path, `Nieznany filtr „${f.name}”. Dostępne: ${FILTERS.join(", ")}.`, base + f.at); },
      embed: (embed) => {
        if (ctx.trigger === "webhook.request") error(path, `Wstawki (@${embed.name}) działają tylko w wiadomościach. W webhooku wstaw wartość, np. {{ ticket.code }}.`, base + embed.at);
        else checkEmbed(embed, path, ctx, customerFacing);
      },
    });
    return source;
  };

  /**
   * Url, headers and body of outgoing webhooks: names must exist, `secrets.*` only here, and only over https.
   * Records the secrets and booking names each request reads, so `send` can be checked where it is called.
   */
  const checkWebhooks = (pending: PendingWebhook[]) => {
    const ctx = ctxFor("webhook.request", [...bookingRoots, "secrets"]);
    for (const { spec, texts, http, urlPath } of pending) {
      const secrets = new Set<string>(); const uses = new Set<string>();
      let secretInUrl = false;
      for (const { text, path, base, part } of texts) {
        if (checkText(text, path, ctx, false, base) === null || !isTemplated(text)) continue;
        const parts = tryParseTemplate(text) as Exclude<ReturnType<typeof tryParseTemplate>, TemplateError>;
        const visit = (node: Node) => {
          for (const chain of chainsIn(node)) {
            if (chain.root === "secrets" && chain.segments.length === 1 && NAME.test(chain.segments[0].name)) {
              secrets.add(chain.segments[0].name);
              if (part === "url") secretInUrl = true;
            }
            if (bookingRoots.includes(chain.root)) uses.add(chain.root);
          }
        };
        walkTemplate(parts, { expr: visit, filter: (f) => f.args.forEach(visit), embed: () => {} });
      }
      spec.secrets = [...secrets].sort();
      spec.uses = bookingRoots.filter((root) => uses.has(root));
      if (http && secrets.size) error(urlPath, "Webhook z sekretami musi iść przez https://, inaczej klucz poleci otwartym tekstem.");
      else if (http) warn(urlPath, "Adres http:// wysyła dane bez szyfrowania. Użyj https://.");
      if (secretInUrl) warn(urlPath, "Sekret w adresie trafia do logów serwerów po drodze. Jeśli dostawca pozwala, przenieś go do nagłówka.");
    }
  };

  /** A reference a customer may trigger: `furtka.open`, `booking.extend(by = 30m)`, `wejscie`. */
  const checkTarget = (node: Node, path: Path, ctx: Ctx): boolean => {
    const chain = chainOf(node);
    if (!chain) return false;
    const { root: name, segments } = chain;
    if (kinds.get(name) === "action" && !segments.length) {
      const action = actionsIn[name];
      if (isObj(action) && action.who !== "customer") error(path, `Akcja „${name}” jest dla ${action.who === "staff" ? "obsługi" : "administratora"}; klientowi można dać tylko akcje who: customer.`, node.at);
      return true;
    }
    if (name === "bookings") { error(path, "Operacji na wielu rezerwacjach nie można dać klientowi.", node.at); return true; }
    if (segments.length !== 1) return false;
    const method = segments[0];
    if (kinds.get(name) === "device") {
      const spec = devices[name] ? (DEVICE_KINDS[devices[name].type].methods as Record<string, MethodSpec>)[method.name] : undefined;
      if (!spec) return false;
      if (!spec.customer) error(path, `Metody „${name}.${method.name}” nie można dać klientowi.`, method.at);
      if (!deviceOwner.has(name)) error(path, `Urządzenie „${name}” nie należy do żadnej przestrzeni, więc link nie zadziała.`, method.at);
      return true;
    }
    if (name === "booking") {
      const spec = (BUILTINS.booking.methods as Record<string, MethodSpec>)[method.name];
      if (!spec) return false;
      if (!spec.customer) error(path, `Metody „booking.${method.name}” nie można dać klientowi.`, method.at);
      for (const a of method.args ?? []) {
        if (!a.name || !(a.name in spec.params)) error(path, `Metoda booking.${method.name} nie ma argumentu „${a.name ?? "?"}”.`, a.value.at);
        else for (const c of chainsIn(a.value)) checkChain(c, ctx, path, 0, false);
      }
      return true;
    }
    return false;
  };

  const checkEmbed = (embed: { name: string; args: { name?: string; value: Node }[]; at: number }, path: Path, ctx: Ctx, customerFacing: boolean) => {
    const spec = EMBEDS[embed.name];
    if (!spec) { error(path, `Nieznana wstawka @${embed.name}. Dostępne: ${Object.keys(EMBEDS).map((n) => `@${n}`).join(", ")}.`, embed.at); return; }
    if (embed.args.length !== spec.args.length) { error(path, `@${embed.name} przyjmuje ${spec.args.length} argument(y): ${spec.args.join(", ") || "brak"}.`, embed.at); return; }
    spec.args.forEach((kind, i) => {
      const node = embed.args[i].value;
      if (kind === "target") {
        if (!customerFacing) error(path, "Linki do metod działają tylko w wiadomościach dla klienta.", node.at);
        else if (!checkTarget(node, path, ctx)) error(path, "Oczekiwano metody do wykonania, np. furtka.open, booking.cancel albo nazwy akcji who: customer.", node.at);
      } else if (kind === "value") {
        if (!(embed.name === "qr" && customerFacing && checkTarget(node, path, ctx))) for (const c of chainsIn(node)) checkChain(c, ctx, path, 0, false);
      } else if (kind === "text") for (const c of chainsIn(node)) checkChain(c, ctx, path, 0, false);
    });
  };

  const methodsOf = (target: Chain, ctx: Ctx, path: Path): Record<string, MethodSpec> | null => {
    const { root: name, segments } = target;
    const kind = kinds.get(name);
    if (kind === "device" && !segments.length) return devices[name] ? DEVICE_KINDS[devices[name].type].methods as Record<string, MethodSpec> : null;
    if (kind === "space" && !segments.length) return SPACE.methods;
    if (kind === "action" && !segments.length) return { run: ACTION.run };
    if (kind === "webhook" && !segments.length) {
      if (webhooks[name]?.dir === "in") { error(path, `Webhook „${name}” jest przychodzący; nie da się go wysłać.`, 0, true); return null; }
      return { send: WEBHOOK.send };
    }
    if (name === "bookings") { checkChain(target, ctx, path, 0, true); return QUERY.methods; }
    if (!segments.length && name in BUILTINS) {
      if (!ctx.roots.has(name)) { error(path, `„${name}” nie istnieje w tym miejscu (${describe(ctx.trigger)}).`, 0, true); return null; }
      return BUILTINS[name as Builtin].methods as Record<string, MethodSpec>;
    }
    return null;
  };

  // ------------------------------------------------------------ steps
  const parseSteps = (raw: unknown, path: Path, ctx: Ctx): Step[] => {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw)) { error(path, "do: lista kroków (każdy zaczyna się od „- ”)."); return []; }
    return raw.flatMap((item, i) => { const s = parseStep(item, [...path, i], ctx); return s ? [s] : []; });
  };

  const parseStep = (item: unknown, path: Path, ctx: Ctx): Step | null => {
    const line = src.at(path).line;
    if (typeof item === "string") return callStep(item, null, path, ctx, line, false);
    if (!isObj(item)) { error(path, "Krok: metoda (np. furtka.open), set, if, choose albo wait."); return null; }
    const keys = Object.keys(item);
    if ("if" in item) {
      unknownKeys(item, ["if", "do", "else"], path);
      if (!("do" in item)) error(path, "Po if potrzebne jest do: z listą kroków.");
      const cond = checkExpr(item.if, [...path, "if"], ctx);
      return { k: "if", cond: cond ?? "false", then: parseSteps(item.do, [...path, "do"], ctx), otherwise: parseSteps(item.else, [...path, "else"], ctx), line };
    }
    if (keys.length !== 1) { error(path, "Krok ma jedną nazwę, np. „- furtka.open” albo „- hala.block: { … }”.", 0, true); return null; }
    const [key] = keys; const value = item[key];
    if (key === "set") {
      if (!isObj(value)) { error([...path, "set"], "set: { price: price * 1.2 }."); return null; }
      const values: Record<string, string> = {};
      for (const [target, expr] of Object.entries(value)) {
        const allowed = SETTABLE[target];
        if (!allowed) { error([...path, "set", target], `set zmienia tylko: ${Object.keys(SETTABLE).join(", ")}.`, 0, true); continue; }
        const ok = allowed.triggers.some((t) => t === ctx.trigger || (t === "booking.*" && ctx.roots.has("booking")));
        if (!ok) { error([...path, "set", target], `${capital(allowed.label)} można zmienić tylko w: ${allowed.triggers.join(", ")}.`, 0, true); continue; }
        const source = checkExpr(expr, [...path, "set", target], ctx);
        if (source) values[target] = source;
      }
      return { k: "set", values, line };
    }
    if (key === "choose") {
      if (!Array.isArray(value)) { error([...path, "choose"], "choose: lista gałęzi { if: …, do: […] } i na końcu opcjonalnie { else: […] }."); return null; }
      const branches: { cond: string; steps: Step[] }[] = []; let otherwise: Step[] = [];
      value.forEach((b, i) => {
        const bp = [...path, "choose", i];
        if (isObj(b) && "else" in b) { otherwise = parseSteps(b.else, [...bp, "else"], ctx); if (i !== value.length - 1) error(bp, "else musi być ostatnią gałęzią."); return; }
        if (!isObj(b) || !("if" in b) || !("do" in b)) { error(bp, "Gałąź: { if: warunek, do: [kroki] }."); return; }
        unknownKeys(b, ["if", "do"], bp);
        branches.push({ cond: checkExpr(b.if, [...bp, "if"], ctx) ?? "false", steps: parseSteps(b.do, [...bp, "do"], ctx) });
      });
      return { k: "choose", branches, otherwise, line };
    }
    if (key === "wait") {
      if (ctx.decision) { error(path, "W decyzji (booking.requested, booking.pricing) nie można czekać.", 0, true); return null; }
      if (isObj(value) && "until" in value) { const until = checkExpr(value.until, [...path, "wait", "until"], ctx); return until ? { k: "wait", until, line } : null; }
      const ms = parseDuration(value);
      if (ms === null || ms > 30 * 86_400_000) { error([...path, "wait"], "wait: np. 5m albo { until: wyrażenie } (najwyżej 30 dni)."); return null; }
      return { k: "wait", ms, line };
    }
    if (key === "do" || key === "else") { error(path, `„${key}” bez if.`, 0, true); return null; }
    return callStep(key, value, path, ctx, line, true);
  };

  const callStep = (key: string, value: unknown, path: Path, ctx: Ctx, line: number, keyed: boolean): Step | null => {
    const at = keyed ? [...path, key] : path;
    const node = tryParseExpr(key);
    if (node instanceof ExprError) { error(at, `Krok: ${node.message}.`, node.at, keyed); return null; }
    const chain = chainOf(node);
    const last = chain?.segments[chain.segments.length - 1];
    if (!chain || !last || last.args) { error(at, "Krok to obiekt.metoda, np. furtka.open albo booking.cancel: { refund: 100% }.", 0, keyed); return null; }
    const targetChain: Chain = { ...chain, segments: chain.segments.slice(0, -1) };
    const methods = methodsOf(targetChain, ctx, at);
    if (!methods) {
      if (!errors.length || errors[errors.length - 1].line !== src.at(at, 0, keyed).line) {
        error(at, kinds.has(chain.root) || chain.root in BUILTINS ? `„${key.slice(0, last.at - 1)}” nie ma metod.` : `Nieznana nazwa „${chain.root}”.`, chain.at, keyed);
      }
      return null;
    }
    const spec = methods[last.name];
    if (!spec) { error(at, `Brak metody „${last.name}”. Dostępne: ${Object.keys(methods).join(", ") || "brak"}.`, last.at, keyed); return null; }
    if (ctx.decision && !spec.decision) { error(at, `W decyzji (${ctx.trigger}) wolno tylko sprawdzać, zmieniać wartości (set) i odrzucać (booking.reject). „${key}” przenieś do reguły po potwierdzeniu.`, 0, keyed); return null; }
    if (spec.decision && ctx.trigger !== "booking.requested") { error(at, "booking.reject działa tylko w regule when: booking.requested.", 0, keyed); return null; }
    if (ctx.customer) {
      if (chain.root === "bookings") { error(at, "Akcja klienta nie może zmieniać innych rezerwacji.", 0, keyed); return null; }
      const isDevice = kinds.get(chain.root) === "device";
      if (!spec.customer && !(chain.root === "booking")) { error(at, `Akcja klienta nie może wywołać „${key}”.`, 0, keyed); return null; }
      if (isDevice && !deviceOwner.has(chain.root)) error(at, `Urządzenie „${chain.root}” nie należy do żadnej przestrzeni.`, 0, keyed);
    }
    const hook = kinds.get(chain.root) === "webhook" ? webhooks[chain.root] : undefined;
    if (hook?.dir === "out") {
      const missing = hook.uses.filter((root) => !ctx.roots.has(root));
      if (missing.length) error(at, `Webhook „${chain.root}” używa ${missing.map((root) => `${root}.*`).join(", ")}, a tu tego nie ma (${describe(ctx.trigger)}).`, 0, keyed);
    }
    if (kinds.get(chain.root) === "action") {
      const act = actionsIn[chain.root];
      if (isObj(act) && act.who === "customer" && !ctx.roots.has("booking")) error(at, `Akcja „${chain.root}” działa w kontekście rezerwacji klienta; tu jej nie ma.`, 0, keyed);
    }
    const args: Record<string, string> = {};
    if (value !== null && value !== undefined) {
      if (!isObj(value)) { error(at, "Argumenty metody: mapa, np. { for: 30m, reason: Sprzątanie }."); return null; }
      for (const [name, v] of Object.entries(value)) {
        const param = spec.params[name];
        const ap = [...at, name];
        if (!param) { error(ap, `Metoda „${last.name}” nie ma argumentu „${name}”${Object.keys(spec.params).length ? ` (są: ${Object.keys(spec.params).join(", ")})` : ""}.`, 0, true); continue; }
        if (param.kind === "message") {
          if (!messageNames.has(String(v))) error(ap, `Nie ma wiadomości „${String(v)}” w messages.`);
          args[name] = String(v);
        } else if (param.kind === "text") { const t = checkText(v, ap, ctx, false); if (t !== null) args[name] = t; }
        else { const e = checkExpr(typeof v === "number" ? String(v) : v, ap, ctx); if (e) args[name] = e; }
      }
    }
    const given = isObj(value) ? Object.keys(value) : [];
    for (const [name, param] of Object.entries(spec.params)) if (param.required && !given.includes(name)) error(at, `Metoda „${last.name}” potrzebuje argumentu „${name}”.`, 0, keyed);
    if (last.name === "notify" && chain.root === "customer" && !("message" in args) && !("text" in args)) error(at, "customer.notify potrzebuje message albo text.", 0, keyed);
    if (chain.root === "bookings" && ["cancel", "move"].includes(last.name)) {
      const filters = new Set(chain.segments[0]?.args?.map((a) => a.name));
      if (!filters.has("space") || !(filters.has("date") || filters.has("from") || filters.has("week"))) warn(at, "Operacja na wielu rezerwacjach bez filtra space i date może objąć więcej, niż chcesz.", 0, keyed);
    }
    return { k: "call", target: key.slice(0, last.at - 1), method: last.name, args, line };
  };

  return { ctxFor, bookingRoots, checkExpr, checkText, checkWebhooks, parseSteps };
}
