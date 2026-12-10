import { isMap as isYamlMap, isNode, isScalar, LineCounter, parseDocument } from "yaml";
import type { PlanError, PlanErrorCode } from "./types";

export type Source = ReturnType<typeof parseSource>;
export type Path = (string | number)[];
export function parseSource(yaml: string, file?: string) {
  const counter = new LineCounter();
  const doc = parseDocument(yaml, { lineCounter: counter, uniqueKeys: true });
  const errors: PlanError[] = doc.errors.map((error) => ({
    code: "yaml_syntax" as const, ...counter.linePos(error.pos[0]), message: error.message, ...(file ? { file } : {}),
  })).map(({ col, ...error }) => ({ ...error, column: col }));
  return { doc, counter, file, errors };
}

export function locate(sources: Source[], path: Path): { line: number; column: number; file?: string } {
  // Try the exact path in each source before falling back to an ancestor in the child document.
  for (let length = path.length; length >= 0; length--) {
    for (const { doc, counter, file } of sources) {
      // Point at the key of a map entry (`max_slot:`), not its value, so the editor marks the line you typed.
      const parent = length ? (length > 1 ? doc.getIn(path.slice(0, length - 1), true) : doc.contents) : null;
      const pair = isYamlMap(parent) ? parent.items.find((item) => isScalar(item.key) && item.key.value === path[length - 1]) : undefined;
      if (pair && isScalar(pair.key) && pair.key.range) {
        const { line, col } = counter.linePos(pair.key.range[0]);
        return { line, column: col, ...(file ? { file } : {}) };
      }
      const node = length ? doc.getIn(path.slice(0, length), true) : doc.contents;
      if (isNode(node) && node.range) {
        const { line, col } = counter.linePos(node.range[0]);
        return { line, column: col, ...(file ? { file } : {}) };
      }
    }
  }
  return { line: 1, column: 1 };
}

export type Report = (code: PlanErrorCode, path: Path, message: string) => void;
export function isMap(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
/** Maps merge recursively; arrays, null and scalar values replace inherited values. */
export function mergeMaps(base: Record<string, unknown>, override: Record<string, unknown>): Record<string, unknown> {
  const out = { ...base };
  for (const [key, value] of Object.entries(override)) {
    // Avoid assigning prototype setters when parsing untrusted YAML keys.
    Object.defineProperty(out, key, {
      value: isMap(value) && isMap(base[key]) ? mergeMaps(base[key], value) : value,
      enumerable: true, configurable: true, writable: true,
    });
  }
  return out;
}

/**
 * Structural equality for compiled plans. Postgres `jsonb` reorders object keys, so a model read
 * back from `plan_version.compiled` never matches a fresh one under plain `JSON.stringify`.
 */
export function sameJson(a: unknown, b: unknown): boolean {
  return canonical(a) === canonical(b);
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (isMap(value)) {
    return `{${Object.keys(value).filter((key) => value[key] !== undefined).sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
