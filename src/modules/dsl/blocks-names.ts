/** Shared pieces of the block editor: Blockly JSON shapes and the names a plan declares. */
import { ACTION, BUILTINS, BUILTIN_SCHEDULES, DEVICE_KINDS, SPACE, WEBHOOK, type DeviceKind, type MethodSpec } from "./catalog";
import { isObj } from "./source";

// ---------------------------------------------------------------- Blockly JSON shapes

/** Blockly serialization of one block (`Blockly.serialization.blocks`). */
export type BlockState = {
  type: string;
  id?: string;
  x?: number;
  y?: number;
  fields?: Record<string, string>;
  inputs?: Record<string, { block?: BlockState }>;
  next?: { block?: BlockState };
};
export type Workspace = { blocks: { languageVersion: 0; blocks: BlockState[] } };
/** Blockly JSON block definition (`Blockly.common.defineBlocksWithJsonArray`). */
export type BlockDef = { type: string } & Record<string, unknown>;
export type ToolboxItem = { kind: "block"; type: string; fields?: Record<string, string>; inputs?: BlockState["inputs"] };
export type Toolbox = { kind: "categoryToolbox"; contents: { kind: "category"; name: string; colour: string; contents: ToolboxItem[] }[] };

export type BlockPlan =
  | { ok: true; defs: BlockDef[]; toolbox: Toolbox; workspace: Workspace }
  | { ok: false; line: number; column: number; message: string };
export type BlockIssue = { blockId: string; message: string; severity: "error" | "warning" };

export const COLOR = {
  rule: "#d97706", action: "#c2410c", cond: "#0284c7", value: "#0e7490", math: "#4f46e5", device: "#7c3aed",
  booking: "#059669", notify: "#db2777", space: "#16a34a", run: "#9333ea", control: "#475569", arg: "#64748b",
};

/** Positional argument (no `name =`). */
export const NO_NAME = "_";

// ---------------------------------------------------------------- names declared in the plan

export type Names = {
  devices: Map<string, DeviceKind | undefined>;
  spaces: string[];
  schedules: Map<string, string>;
  fields: Map<string, string>;
  hooksIn: Map<string, string[]>;
  hooksOut: Map<string, string[]>;
  actions: Map<string, { label: string; ask: Map<string, string> }>;
};

const keysOf = (v: unknown) => (isObj(v) ? Object.keys(v) : []);
const str = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v : fallback);

export function namesOf(root: Record<string, unknown>): Names {
  const section = (key: string) => (isObj(root[key]) ? root[key] : {});
  const devices = new Map(Object.entries(section("devices")).map(([n, d]) => {
    const type = isObj(d) && typeof d.type === "string" && d.type in DEVICE_KINDS ? (d.type as DeviceKind) : undefined;
    return [n, type] as const;
  }));
  const schedules = new Map<string, string>(Object.entries(BUILTIN_SCHEDULES).map(([n, s]) => [n, s.label]));
  for (const [n, s] of Object.entries(section("extra_schedules"))) schedules.set(n, isObj(s) ? str(s.label, n) : n);
  const fields = new Map(Object.entries(section("extra_fields")).map(([n, f]) => [n, isObj(f) ? str(f.label, n) : n] as const));
  const hooksIn = new Map<string, string[]>(); const hooksOut = new Map<string, string[]>();
  for (const [n, h] of Object.entries(section("webhooks"))) {
    if (isObj(h) && h.receive !== undefined) hooksIn.set(n, keysOf(h.receive));
    else hooksOut.set(n, isObj(h) ? keysOf(h.response) : []);
  }
  const actions = new Map(Object.entries(section("actions")).map(([n, a]) => {
    const ask = new Map(Object.entries(isObj(a) && isObj(a.ask) ? a.ask : {}).map(([f, s]) => [f, isObj(s) ? str(s.label, f) : f] as const));
    return [n, { label: isObj(a) ? str(a.label, n) : n, ask }] as const;
  }));
  return { devices, spaces: Object.keys(section("spaces")), schedules, fields, hooksIn, hooksOut, actions };
}

/** Methods a step target offers; null when the name has none (or is unknown). */
export function methodsOf(names: Names, target: string): Record<string, MethodSpec> | null {
  if (names.devices.has(target)) { const t = names.devices.get(target); return t ? DEVICE_KINDS[t].methods : null; }
  if (names.spaces.includes(target)) return SPACE.methods;
  if (names.actions.has(target)) return { run: ACTION.run };
  if (names.hooksOut.has(target)) return { send: WEBHOOK.send };
  if (target in BUILTINS) return BUILTINS[target as keyof typeof BUILTINS].methods as Record<string, MethodSpec>;
  return null;
}

/** What the plan uses beyond the catalog, so that every dropdown can show it. */
export type Used = { refs: Set<string>; triggers: Set<string>; days: Set<string>; methods: Map<string, Set<string>>; params: Set<string>; sets: Set<string>; bulk: Set<string>; asks: Set<string> };

export const link = (blocks: BlockState[]): { block?: BlockState } | undefined => {
  if (!blocks.length) return undefined;
  for (let i = 0; i < blocks.length - 1; i++) blocks[i].next = { block: blocks[i + 1] };
  return { block: blocks[0] };
};
export const input = (block: BlockState | undefined) => (block ? { block } : {});
