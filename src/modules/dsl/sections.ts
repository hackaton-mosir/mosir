/** Section compilers: names, devices, schedules, fields, spaces, payment and webhooks. */
import {
  ASK_TYPES, BUILTIN_SCHEDULES, CUSTOMER_GROUPS, DEFAULT_MESSAGES, DEVICE_KINDS, DRIVERS, FIELD_TYPES, PAYMENTS,
  SPACE_OPTIONS, WEBHOOK_FIELD_TYPES, type DeviceKind,
} from "./catalog";
import type { AskSpec, DeviceSpec, FieldSpec, ScheduleSpec, SellSpec, SpaceSpec, WebhookSpec } from "./model";

import { NAME, RESERVED, isObj, parseCurl, parseDuration, type NameKind, type Path, type Unit } from "./source";

type OutWebhook = Extract<WebhookSpec, { dir: "out" }>;
/** A piece of request text: `base` is where it starts inside the YAML value at `path`. */
export type WebhookText = { text: string; path: Path; base: number; part: "url" | "header" | "body" };
export type PendingWebhook = { name: string; spec: OutWebhook; texts: WebhookText[]; http: boolean; urlPath: Path };
/** HTTP token characters (RFC 9110). */
const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]+$/;

const FIELD_HINT: Record<FieldSpec["type"], string> = {
  number: "default: liczba, np. 2.", money: "default: kwota, np. 20zł albo 12.50zł.",
  percent: "default: procent, np. 20%.", duration: "default: czas, np. 30m albo 2h.",
};

/** Field value in the unit the CMS shows: number, złote, percent, minutes. */
function fieldValue(type: FieldSpec["type"], raw: unknown): number | null {
  const text = String(raw).trim().replace(",", ".");
  const plain = typeof raw === "number" ? raw : null;
  const unit = (suffix: string) => (text.endsWith(suffix) && /^\d+(\.\d+)?$/.test(text.slice(0, -suffix.length).trim()) ? Number(text.slice(0, -suffix.length)) : plain);
  if (type === "money") return unit("zł");
  if (type === "percent") return unit("%");
  if (type === "duration") { const ms = parseDuration(text); return ms !== null ? ms / 60_000 : plain; }
  return plain;
}

export function compileSections(u: Unit) {
  const { root, errors, error, warn, unknownKeys, kinds, devices, deviceOwner, webhooks } = u;
  // ------------------------------------------------------------ names
  for (const name of Object.keys(BUILTIN_SCHEDULES)) kinds.set(name, "schedule");
  const declare = (section: string, kind: NameKind) => {
    const value = root[section];
    if (value === undefined || value === null) return {};
    if (!isObj(value)) { error([section], `Sekcja „${section}” musi być mapą nazw.`); return {}; }
    for (const name of Object.keys(value)) {
      if (!NAME.test(name)) error([section, name], `Nazwa „${name}”: małe litery, cyfry i _, bez polskich znaków (np. furtka_od_boiska).`, 0, true);
      else if (RESERVED.has(name) || (kind !== "schedule" && name in BUILTIN_SCHEDULES) || (kind === "schedule" && name in BUILTIN_SCHEDULES)) {
        error([section, name], `Nazwa „${name}” jest zarezerwowana przez system.`, 0, true);
      } else if (kinds.has(name)) error([section, name], `Nazwa „${name}” jest już użyta w innej sekcji. Nazwy w planie muszą być unikalne.`, 0, true);
      else kinds.set(name, kind);
    }
    return value;
  };
  const spacesIn = declare("spaces", "space");
  const devicesIn = declare("devices", "device");
  const schedulesIn = declare("extra_schedules", "schedule");
  const fieldsIn = declare("extra_fields", "field");
  const webhooksIn = declare("webhooks", "webhook");
  const actionsIn = declare("actions", "action");
  u.actionsIn = actionsIn;

  // ------------------------------------------------------------ devices
  for (const [name, raw] of Object.entries(devicesIn)) {
    const path = ["devices", name];
    if (!isObj(raw)) { error(path, "Urządzenie: { type: …, driver: … }."); continue; }
    unknownKeys(raw, ["type", "driver", "accepts", "only"], path);
    const type = raw.type as DeviceKind;
    if (!(type in DEVICE_KINDS)) { error([...path, "type"], `Nieznany rodzaj urządzenia. Dostępne: ${Object.keys(DEVICE_KINDS).join(", ")}.`); continue; }
    if (raw.driver === undefined) { error(path, "Urządzenie potrzebuje driver, np. sim albo ttlock.", 0, true); continue; }
    const driver = String(raw.driver);
    const spec = DRIVERS[driver];
    if (!spec) { error([...path, "driver"], `Sterownik „${driver}” nie jest zainstalowany. Dostępne: ${Object.keys(DRIVERS).join(", ")}.`); continue; }
    if (!spec.kinds.includes(type)) error([...path, "driver"], `Sterownik „${driver}” nie obsługuje rodzaju „${type}” (obsługuje: ${spec.kinds.join(", ")}).`);
    const device: DeviceSpec = { type, driver };
    if (raw.accepts !== undefined) {
      if (raw.accepts !== "pin" && raw.accepts !== "qr") error([...path, "accepts"], "accepts: pin albo qr.");
      else if (type !== "lock" && type !== "turnstile") error([...path, "accepts"], "Kod z biletu przyjmują tylko zamki i kołowroty.");
      else if (!spec.accepts.includes(raw.accepts)) error([...path, "accepts"], `Sterownik „${driver}” nie przyjmuje kodów ${raw.accepts}.`);
      else device.accepts = raw.accepts;
    }
    if (raw.only !== undefined) {
      if (raw.only !== "dark" || type !== "light") error([...path, "only"], "only: dark działa tylko dla światła.");
      else device.only = "dark";
    }
    devices[name] = device;
  }

  // ------------------------------------------------------------ schedules and fields
  const schedules: Record<string, ScheduleSpec> = {};
  for (const [name, s] of Object.entries(BUILTIN_SCHEDULES)) schedules[name] = { label: s.label, owner: s.owner, builtin: true, ...("settingKey" in s ? { settingKey: s.settingKey } : {}) };
  for (const [name, raw] of Object.entries(schedulesIn)) {
    const path = ["extra_schedules", name];
    if (!isObj(raw) || typeof raw.label !== "string") { error(path, "Grafik: { label: Opis dla dyrektora }."); continue; }
    unknownKeys(raw, ["label", "owner"], path);
    const owner = raw.owner ?? "school";
    if (owner !== "school" && owner !== "operator") error([...path, "owner"], "owner: school (dyrektor) albo operator (MOSiR).");
    schedules[name] = { label: raw.label, owner: owner as "school", builtin: false, settingKey: `grafik_${name}` };
  }
  const fields: Record<string, FieldSpec> = {};
  for (const [name, raw] of Object.entries(fieldsIn)) {
    const path = ["extra_fields", name];
    if (!isObj(raw)) { error(path, "Pole: { type: number, label: …, default: … }."); continue; }
    unknownKeys(raw, ["type", "label", "default", "owner"], path);
    if (!FIELD_TYPES.includes(raw.type as never)) { error([...path, "type"], `Typ pola: ${FIELD_TYPES.join(", ")}.`); continue; }
    const type = raw.type as FieldSpec["type"];
    if (typeof raw.label !== "string") error([...path, "label"], "Pole potrzebuje label (podpis w CMS-ie).");
    const owner = raw.owner ?? "school";
    if (owner !== "school" && owner !== "operator") error([...path, "owner"], "owner: school albo operator.");
    const value = raw.default === undefined ? 0 : fieldValue(type, raw.default);
    if (value === null) error([...path, "default"], FIELD_HINT[type]);
    fields[name] = { type, label: String(raw.label ?? name), owner: owner as "school", default: value ?? 0 };
  }

  // ------------------------------------------------------------ spaces
  const spaces: Record<string, SpaceSpec> = {};
  const spaceNames = Object.keys(spacesIn);
  if (!spaceNames.length && !errors.some((e) => e.message.includes("spaces"))) errors.push({ line: 1, column: 1, message: "Plan potrzebuje sekcji spaces z co najmniej jedną przestrzenią.", severity: "error" });
  if (spaceNames.length > 1) error(["spaces", spaceNames[1]], "Na razie obiekt ma jedną przestrzeń. Podziel ją na części opcją parts.", 0, true);
  for (const [name, raw] of Object.entries(spacesIn)) {
    const path = ["spaces", name];
    if (!isObj(raw)) { error(path, "Przestrzeń: { slot: 60m, devices: […], sell: {…} }."); continue; }
    unknownKeys(raw, [...SPACE_OPTIONS, "devices", "sell"], path);
    const base = sellOptions(raw, path, { slotMinutes: 60, parts: 1, recurring: false, approval: false, maxSlots: 2 }) as SellSpec;
    const space: SpaceSpec = { ...base, devices: [], openDuring: [], closedDuring: [], ask: askSpec(raw.ask, [...path, "ask"]), sell: {} };
    if (raw.label !== undefined) {
      if (typeof raw.label !== "string") error([...path, "label"], "label: napis widoczny w portalu, np. Cała sala gimnastyczna.");
      else space.label = raw.label;
    }
    if (raw.devices !== undefined) {
      if (!Array.isArray(raw.devices)) error([...path, "devices"], "devices: lista nazw urządzeń, np. [furtka, drzwi].");
      else raw.devices.forEach((d, i) => {
        const dn = String(d);
        if (kinds.get(dn) !== "device") error([...path, "devices", i], `„${dn}” nie jest urządzeniem z sekcji devices.`);
        else if (deviceOwner.has(dn)) error([...path, "devices", i], `Urządzenie „${dn}” należy już do przestrzeni „${deviceOwner.get(dn)}”.`);
        else { deviceOwner.set(dn, name); space.devices.push(dn); }
      });
    }
    for (const key of ["open_during", "closed_during"] as const) {
      if (raw[key] === undefined) continue;
      if (!Array.isArray(raw[key])) { error([...path, key], `${key}: lista nazw grafików.`); continue; }
      (raw[key] as unknown[]).forEach((s, i) => {
        const sn = String(s);
        if (kinds.get(sn) !== "schedule") error([...path, key, i], `„${sn}” nie jest grafikiem (wbudowane: ${Object.keys(BUILTIN_SCHEDULES).join(", ")}; własne w extra_schedules).`);
        // Built-in schedules already shape the calendar; closing during them would double-book their data.
        else if (key === "closed_during" && sn in BUILTIN_SCHEDULES) error([...path, key, i], `„${sn}” jest grafikiem wbudowanym i system sam go uwzględnia. W closed_during podaj grafik z extra_schedules.`);
        else (key === "open_during" ? space.openDuring : space.closedDuring).push(sn);
      });
    }
    if (raw.season !== undefined) {
      const m = /^\s*(\d{1,2}) ([a-z]{3}) - (\d{1,2}) ([a-z]{3})\s*$/.exec(String(raw.season));
      const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
      if (!m || !months.includes(m[2]) || !months.includes(m[4])) error([...path, "season"], "season: np. 1 apr - 31 oct.");
      else {
        const md = (d: string, mon: string) => `${String(months.indexOf(mon) + 1).padStart(2, "0")}-${d.padStart(2, "0")}`;
        space.season = { from: md(m[1], m[2]), to: md(m[3], m[4]) };
      }
    }
    if (raw.sell !== undefined) {
      if (!isObj(raw.sell)) error([...path, "sell"], "sell: mapa grup klientów, np. { residents: {}, clubs: { recurring: true } }.");
      else for (const [group, opts] of Object.entries(raw.sell)) {
        const gp = [...path, "sell", group];
        if (!CUSTOMER_GROUPS.includes(group as never)) error(gp, `Nieznana grupa klientów. Grupy z CMS-u: ${CUSTOMER_GROUPS.join(", ")}.`, 0, true);
        if (opts !== null && !isObj(opts)) { error(gp, "Opcje grupy: mapa, np. { payment: free }."); continue; }
        const o = opts ?? {};
        unknownKeys(o, SPACE_OPTIONS.filter((k) => !["label", "season", "open_during", "closed_during"].includes(k)), gp);
        space.sell[group] = sellOptions(o, gp, {});
        if (o.ask !== undefined) space.ask = { ...space.ask, ...askSpec(o.ask, [...gp, "ask"]) };
      }
    }
    spaces[name] = space;
  }
  for (const name of Object.keys(devices)) if (!deviceOwner.has(name)) warn(["devices", name], `Urządzenie „${name}” nie jest przypisane do żadnej przestrzeni (spaces.*.devices).`, 0, true);

  // ------------------------------------------------------------ payment
  let payment = "mock";
  if (root.payment !== undefined) {
    if (typeof root.payment !== "string" || !PAYMENTS[root.payment]) error(["payment"], `Nieznany dostawca płatności. Dostępne: ${Object.keys(PAYMENTS).join(", ")}.`);
    else payment = root.payment;
  }

  // ------------------------------------------------------------ messages (names first; bodies checked below)
  const messagesIn = isObj(root.messages) ? root.messages : {};
  if (root.messages !== undefined && !isObj(root.messages)) error(["messages"], "messages: mapa nazwa → treść.");
  const messageNames = new Set([...DEFAULT_MESSAGES, ...Object.keys(messagesIn)]);
  u.messageNames = messageNames;

  // ------------------------------------------------------------ webhooks
  const pendingOnError: { name: string; spec: OutWebhook; raw: unknown }[] = [];
  const pendingTemplates: PendingWebhook[] = [];
  for (const [name, raw] of Object.entries(webhooksIn)) {
    const path = ["webhooks", name];
    if (!isObj(raw)) { error(path, "Webhook: receive: {…} albo request/curl + response."); continue; }
    if (raw.receive !== undefined) {
      unknownKeys(raw, ["receive"], path);
      if (!isObj(raw.receive)) { error([...path, "receive"], "receive: mapa pole → typ."); continue; }
      const fieldsSpec: Record<string, { type: string; optional: boolean }> = {};
      for (const [f, t] of Object.entries(raw.receive)) {
        const type = isObj(t) ? t.type : t;
        if (!WEBHOOK_FIELD_TYPES.includes(type as never)) error([...path, "receive", f], `Typ pola: ${WEBHOOK_FIELD_TYPES.join(", ")}.`);
        fieldsSpec[f] = { type: String(type), optional: isObj(t) && t.optional === true };
      }
      webhooks[name] = { dir: "in", fields: fieldsSpec };
      continue;
    }
    unknownKeys(raw, ["request", "curl", "headers", "body", "response", "timeout", "retry", "on_error"], path);
    let method = "POST"; let url = ""; let headers: Record<string, string> = {}; let body: unknown;
    /** Every piece of request text with `{{ }}` and where it stands, checked once all names are known. */
    const texts: WebhookText[] = [];
    if (typeof raw.curl === "string") {
      if (raw.request !== undefined) error([...path, "request"], "Użyj albo request, albo curl.");
      const parsed = parseCurl(raw.curl);
      if ("error" in parsed) error([...path, "curl"], parsed.error);
      else {
        ({ method, url, headers, body } = parsed);
        // Positions inside the curl text: the token as written, or its start when shell escapes changed it.
        const at = (text: string) => Math.max(0, (raw.curl as string).indexOf(text));
        const curlPath = [...path, "curl"];
        texts.push({ text: url, path: curlPath, base: at(url), part: "url" });
        for (const value of Object.values(headers)) texts.push({ text: value, path: curlPath, base: at(value), part: "header" });
        if (typeof body === "string") texts.push({ text: body, path: curlPath, base: at(body), part: "body" });
      }
    } else if (typeof raw.request === "string") {
      // Spaces are allowed only inside {{ }}, so `POST https://api.pl/{{ booking.id }}` is one address.
      const m = /^(GET|POST|PUT|PATCH|DELETE)\s+(https?:\/\/(?:\{\{[^}]*\}\}|\S)+)$/.exec(raw.request.trim());
      if (!m) error([...path, "request"], "request: METODA adres, np. POST https://api.example.pl/zlecenia.");
      else { method = m[1]; url = m[2]; texts.push({ text: url, path: [...path, "request"], base: raw.request.indexOf(url), part: "url" }); }
      if (raw.headers !== undefined) {
        if (!isObj(raw.headers)) error([...path, "headers"], "headers: mapa nagłówek → wartość.");
        else headers = Object.fromEntries(Object.entries(raw.headers).map(([k, v]) => {
          texts.push({ text: String(v), path: [...path, "headers", k], base: 0, part: "header" });
          return [k, String(v)];
        }));
      }
      body = raw.body;
      const walk = (value: unknown, at: Path): void => {
        if (typeof value === "string") texts.push({ text: value, path: at, base: 0, part: "body" });
        else if (Array.isArray(value)) value.forEach((item, i) => walk(item, [...at, i]));
        else if (isObj(value)) for (const [k, item] of Object.entries(value)) walk(item, [...at, k]);
      };
      walk(body, [...path, "body"]);
    } else { error(path, "Webhook wychodzący potrzebuje request albo curl.", 0, true); continue; }
    for (const header of Object.keys(headers)) {
      if (!HEADER_NAME.test(header)) error(typeof raw.curl === "string" ? [...path, "curl"] : [...path, "headers", header], `Nagłówek „${header}”: litery, cyfry i -, np. X-Api-Key.`, 0, typeof raw.curl !== "string");
    }
    const response: Record<string, { type: string; path?: string }> = {};
    if (raw.response !== undefined) {
      if (!isObj(raw.response)) error([...path, "response"], "response: mapa pole → typ.");
      else for (const [f, t] of Object.entries(raw.response)) {
        const type = isObj(t) ? t.type : t;
        if (!WEBHOOK_FIELD_TYPES.includes(type as never)) error([...path, "response", f], `Typ pola: ${WEBHOOK_FIELD_TYPES.join(", ")}.`);
        response[f] = { type: String(type), ...(isObj(t) && typeof t.path === "string" ? { path: t.path } : {}) };
      }
    }
    const timeoutMs = raw.timeout === undefined ? 10_000 : parseDuration(raw.timeout);
    if (timeoutMs === null || timeoutMs > 30_000) error([...path, "timeout"], "timeout: np. 5s (najwyżej 30s).");
    const retry = raw.retry === undefined ? 2 : Number(raw.retry);
    if (!Number.isInteger(retry) || retry < 0 || retry > 5) error([...path, "retry"], "retry: liczba od 0 do 5.");
    const spec: OutWebhook = { dir: "out", method, url, headers, body, response, timeoutMs: timeoutMs ?? 10_000, retry, onError: [], secrets: [], uses: [] };
    webhooks[name] = spec;
    pendingTemplates.push({ name, spec, texts, http: url.startsWith("http://"), urlPath: typeof raw.curl === "string" ? [...path, "curl"] : [...path, "request"] });
    if (raw.on_error !== undefined) pendingOnError.push({ name, spec, raw: raw.on_error });
  }

  return { spaces, schedules, fields, payment, messagesIn, pendingOnError, pendingTemplates, askSpec };

  function sellOptions(o: Record<string, unknown>, path: Path, base: Partial<SellSpec>): Partial<SellSpec> {
    const out: Partial<SellSpec> = { ...base };
    if (o.slot !== undefined) {
      const ms = parseDuration(o.slot);
      if (ms === null || ms % 900_000 !== 0 || ms < 900_000 || ms > 8 * 3_600_000) error([...path, "slot"], "slot: wielokrotność 15 minut, od 15m do 8h (np. 60m, 90m, 4h).");
      else out.slotMinutes = ms / 60_000;
    }
    const int = (key: string, min: number, max: number, set: (n: number) => void) => {
      if (o[key] === undefined) return;
      const n = Number(o[key]);
      if (!Number.isInteger(n) || n < min || n > max) error([...path, key], `${key}: liczba od ${min} do ${max}.`);
      else set(n);
    };
    int("parts", 1, 20, (n) => (out.parts = n));
    int("places", 1, 200, (n) => (out.places = n));
    int("max_slots", 1, 8, (n) => (out.maxSlots = n));
    for (const key of ["recurring", "approval"] as const) if (o[key] !== undefined) {
      if (typeof o[key] !== "boolean") error([...path, key], `${key}: true albo false.`);
      else out[key] = o[key] as boolean;
    }
    if (o.only_parts !== undefined) {
      if (!Array.isArray(o.only_parts) || !o.only_parts.every((n) => Number.isInteger(n) && n >= 1)) error([...path, "only_parts"], "only_parts: lista numerów części, np. [1, 2].");
      else out.onlyParts = o.only_parts as number[];
    }
    if (o.payment !== undefined) {
      if (typeof o.payment !== "string" || !PAYMENTS[o.payment]) error([...path, "payment"], `Płatność: ${Object.keys(PAYMENTS).join(", ")}.`);
      else out.payment = o.payment;
    }
    return out;
  }
  function askSpec(raw: unknown, path: Path): Record<string, AskSpec> {
    if (raw === undefined) return {};
    if (!isObj(raw)) { error(path, "ask: mapa pole → { type, label }."); return {}; }
    const out: Record<string, AskSpec> = {};
    for (const [name, f] of Object.entries(raw)) {
      if (!isObj(f) || !ASK_TYPES.includes(f.type as never)) { error([...path, name], `Pole formularza: { type: ${ASK_TYPES.join("|")}, label: … }.`); continue; }
      out[name] = { type: String(f.type), label: String(f.label ?? name), ...(Array.isArray(f.options) ? { options: f.options.map(String) } : {}) };
    }
    return out;
  }
}
