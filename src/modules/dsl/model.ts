import type { DeviceKind, FieldType } from "./catalog";

/** Compiled plan. Expressions and templates are kept as validated source text. */
export type DslModel = {
  spaces: Record<string, SpaceSpec>;
  devices: Record<string, DeviceSpec>;
  payment: string;
  schedules: Record<string, ScheduleSpec>;
  fields: Record<string, FieldSpec>;
  webhooks: Record<string, WebhookSpec>;
  actions: Record<string, ActionSpec>;
  rules: RuleSpec[];
  messages: Record<string, MessageSpec>;
};

export type SellSpec = {
  slotMinutes: number; parts: number; places?: number; onlyParts?: number[]; recurring: boolean;
  approval: boolean; payment?: string; maxSlots: number;
};
export type SpaceSpec = SellSpec & {
  label?: string;
  devices: string[];
  season?: { from: string; to: string };
  openDuring: string[];
  closedDuring: string[];
  ask: Record<string, AskSpec>;
  sell: Record<string, Partial<SellSpec>>;
};
export type DeviceSpec = { type: DeviceKind; driver: string; accepts?: "pin" | "qr"; only?: "dark" };
export type ScheduleSpec = { label: string; owner: "school" | "operator"; builtin: boolean; settingKey?: string };
/** `default` is in the unit the CMS shows: plain number, złote, percent, minutes. */
export type FieldSpec = { type: FieldType; label: string; default: number; owner: "school" | "operator" };
export type AskSpec = { type: string; label: string; options?: string[] };

export type WebhookSpec =
  | { dir: "in"; fields: Record<string, { type: string; optional: boolean }> }
  | {
    dir: "out"; method: string; url: string; headers: Record<string, string>; body?: unknown;
    response: Record<string, { type: string; path?: string }>; timeoutMs: number; retry: number; onError: Step[];
    /** Names after `secrets.` in url, headers and body: values the CMS must hold before the webhook can be sent. */
    secrets: string[];
    /** Booking names (booking, customer, ticket) the request reads; every `send` must stand where they exist. */
    uses: string[];
  };

export type ActionSpec = { label: string; who: "customer" | "admin" | "staff"; ask: Record<string, AskSpec>; steps: Step[] };

export type Trigger =
  | { k: "event"; object: string; event: string }
  | { k: "relative"; ms: number; dir: "before" | "after" }
  | { k: "every"; days: number[]; time: string };
export type RuleSpec = { name: string; line: number; when: string; trigger: Trigger; if?: string; steps: Step[] };

export type Step =
  | { k: "call"; target: string; method: string; args: Record<string, string>; line: number }
  | { k: "set"; values: Record<string, string>; line: number }
  | { k: "if"; cond: string; then: Step[]; otherwise: Step[]; line: number }
  | { k: "choose"; branches: { cond: string; steps: Step[] }[]; otherwise: Step[]; line: number }
  | { k: "wait"; ms?: number; until?: string; line: number };

export type MessageSpec = { subject?: string; body: string };

export type DslError = { line: number; column: number; message: string; severity: "error" | "warning" };
export type CompileResult = { ok: true; model: DslModel; warnings: DslError[] } | { ok: false; errors: DslError[]; warnings: DslError[] };
