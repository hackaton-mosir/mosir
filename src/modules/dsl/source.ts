/** Shared pieces of the DSL compiler: YAML positions, the compile unit and small parsers. */
import { LineCounter, isMap, isScalar, parseDocument, type Document, type Node as YamlNode, type Scalar } from "yaml";
import { BUILTINS } from "./catalog";
import type { DeviceSpec, DslError, WebhookSpec } from "./model";

export type Path = (string | number)[];
export const NAME = /^[a-z][a-z0-9_]*$/;
export const RESERVED = new Set([...Object.keys(BUILTINS), "and", "or", "not", "in", "true", "false", "null", "space"]);
export const WEEKDAYS: Record<string, number[]> = {
  day: [1, 2, 3, 4, 5, 6, 7], weekday: [1, 2, 3, 4, 5], weekend: [6, 7],
  monday: [1], tuesday: [2], wednesday: [3], thursday: [4], friday: [5], saturday: [6], sunday: [7],
};

export function parseDuration(value: unknown): number | null {
  const m = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)$/.exec(String(value ?? "").trim());
  if (!m) return null;
  return Number(m[1]) * { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[m[2] as "ms"];
}

/** YAML document with positions: every error points at the line and column of the value it is about. */
export class Source {
  readonly doc: Document;
  readonly counter = new LineCounter();
  private readonly lines: string[];
  constructor(readonly text: string) {
    this.doc = parseDocument(text, { lineCounter: this.counter, prettyErrors: false, uniqueKeys: true });
    this.lines = text.split("\n");
  }
  private node(path: Path, key: boolean): YamlNode | null {
    if (key && path.length) {
      const parent = path.length > 1 ? this.doc.getIn(path.slice(0, -1), true) : this.doc.contents;
      if (isMap(parent)) {
        const pair = parent.items.find((p) => isScalar(p.key) && String(p.key.value) === String(path[path.length - 1]));
        if (pair && isScalar(pair.key)) return pair.key;
      }
    }
    const node = path.length ? this.doc.getIn(path, true) : this.doc.contents;
    return node && typeof node === "object" && "range" in (node as object) ? (node as YamlNode) : null;
  }
  /** Position of a value (or key) at `path`, optionally `offset` characters into its text. */
  at(path: Path, offset = 0, key = false): { line: number; column: number } {
    for (let n = path.length; n >= 0; n--) {
      const node = this.node(path.slice(0, n), key && n === path.length);
      if (!node?.range) continue;
      const exact = n === path.length;
      const start = this.counter.linePos(node.range[0]);
      if (!exact || !offset || !isScalar(node)) return { line: start.line, column: start.col };
      const scalar = node as Scalar;
      if (scalar.type === "BLOCK_LITERAL" || scalar.type === "BLOCK_FOLDED") {
        const value = String(scalar.value);
        const before = value.slice(0, offset);
        const index = before.match(/\n/g)?.length ?? 0;
        const line = start.line + 1 + index;
        const raw = this.lines[line - 1];
        // The block's own indentation: lines indented deeper keep their extra spaces in the value.
        const own = value.split("\n")[index];
        const indent = raw.length - raw.trimStart().length - (own.length - own.trimStart().length);
        return { line, column: indent + 1 + before.length - (before.lastIndexOf("\n") + 1) };
      }
      const quoted = scalar.type === "QUOTE_DOUBLE" || scalar.type === "QUOTE_SINGLE" ? 1 : 0;
      return { line: start.line, column: start.col + quoted + offset };
    }
    return { line: 1, column: 1 };
  }
}

/** What a piece of plan text may reference, depending on where it stands. */
export type Ctx = {
  /** e.g. "booking.ended", "relative", "every", "device", "schedule", "webhook", "action", "message". */
  trigger: string;
  roots: Set<string>;
  decision: boolean;
  customer: boolean;
  inputs: Set<string>;
};

export type NameKind = "space" | "device" | "schedule" | "field" | "webhook" | "action";
type Report = (path: Path, message: string, offset?: number, key?: boolean) => void;

/** State of one compile, shared by the section compilers and the checks. */
export type Unit = {
  src: Source;
  root: Record<string, unknown>;
  errors: DslError[];
  error: Report;
  warn: Report;
  unknownKeys: (obj: Record<string, unknown>, allowed: readonly string[], path: Path) => void;
  /** Every user-declared name (and built-in schedules) with its kind. */
  kinds: Map<string, NameKind>;
  devices: Record<string, DeviceSpec>;
  /** device → space that lists it */
  deviceOwner: Map<string, string>;
  webhooks: Record<string, WebhookSpec>;
  actionsIn: Record<string, unknown>;
  messageNames: Set<string>;
  /** Secret names the CMS holds for this facility; absent when the plan is checked without a facility. */
  knownSecrets?: ReadonlySet<string>;
};

export function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);
}
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export function describe(trigger: string): string {
  switch (trigger) {
    case "every": return "harmonogram nie dotyczy jednej rezerwacji; użyj bookings.where(…)";
    case "device": case "schedule": case "webhook": return "to zdarzenie nie dotyczy jednej rezerwacji; dane są w event";
    case "action": return "akcja administratora nie ma rezerwacji; dane z formularza są w input";
    case "message": return "wiadomość";
    case "webhook.error": return "obsługa błędu webhooka";
    case "webhook.request": return "treść webhooka";
    case "booking.requested": return "rezerwacja jeszcze nie ma biletu";
    default: return trigger;
  }
}

/** Supports the subset of curl that describes one HTTP request: -X, -H, -d/--data, URL. */
export function parseCurl(text: string): { method: string; url: string; headers: Record<string, string>; body?: string } | { error: string } {
  const tokens: string[] = [];
  const re = /'([^']*)'|"((?:\\.|[^"\\])*)"|(\S+)/g;
  for (const m of text.replace(/\\\r?\n/g, " ").matchAll(re)) tokens.push(m[1] ?? (m[2] !== undefined ? m[2].replace(/\\(.)/g, "$1") : m[3]));
  if (tokens[0] !== "curl") return { error: "curl: treść musi zaczynać się od słowa curl." };
  let method = ""; let url = ""; const headers: Record<string, string> = {}; let body: string | undefined;
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === "-X" || t === "--request") method = tokens[++i] ?? "";
    else if (t === "-H" || t === "--header") {
      const h = tokens[++i] ?? ""; const c = h.indexOf(":");
      if (c < 1) return { error: `curl: nagłówek „${h}” ma postać Nazwa: wartość.` };
      headers[h.slice(0, c).trim()] = h.slice(c + 1).trim();
    } else if (t === "-d" || t === "--data" || t === "--data-raw") body = tokens[++i] ?? "";
    else if (/^https?:\/\//.test(t)) url = t;
    else return { error: `curl: opcja „${t}” nie jest obsługiwana (działają -X, -H, -d i adres).` };
  }
  if (!url) return { error: "curl: brakuje adresu https://…" };
  return { method: method || (body !== undefined ? "POST" : "GET"), url, headers, ...(body !== undefined ? { body } : {}) };
}
