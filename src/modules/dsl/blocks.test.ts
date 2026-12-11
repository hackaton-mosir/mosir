import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { applyBlocks, blockIssues, planBlocks, type BlockDef, type BlockState, type Workspace } from "./blocks";
import { compileDsl } from "./compile";

const PLANS = [
  ...readdirSync("docs/dsl").filter((f) => f.endsWith(".yaml")).map((f) => `docs/dsl/${f}`),
  ...readdirSync("plans/demo").filter((f) => f.endsWith(".yaml") && f !== "cms.yaml").map((f) => `plans/demo/${f}`),
];

/** Compiled model without source lines: what the plan means, not where it is written. */
function meaning(text: string) {
  const result = compileDsl(text);
  if (!result.ok) throw new Error(`plan does not compile: ${JSON.stringify(result.errors)}`);
  return JSON.parse(JSON.stringify(result.model, (key, value) => (key === "line" ? undefined : value)));
}

function load(text: string) {
  const plan = planBlocks(text);
  if (!plan.ok) throw new Error(`no blocks: ${plan.line}:${plan.column} ${plan.message}`);
  return plan;
}

function* walk(block: BlockState | undefined): Generator<BlockState> {
  for (let b = block; b; b = b.next?.block) {
    yield b;
    for (const input of Object.values(b.inputs ?? {})) yield* walk(input.block);
  }
}
const all = (ws: Workspace) => ws.blocks.blocks.flatMap((b) => [...walk(b)]);
const find = (ws: Workspace, pred: (b: BlockState) => boolean) => all(ws).find(pred)!;

/** Blockly drops a dropdown value that is not one of its options, so every value must be offered. */
function invalidFields(defs: BlockDef[], blocks: BlockState[]): string[] {
  const byType = new Map(defs.map((d) => [d.type, d]));
  const problems: string[] = [];
  for (const b of blocks) {
    const def = byType.get(b.type);
    if (!def) { problems.push(`no definition for ${b.type}`); continue; }
    const args = Object.entries(def).filter(([k]) => /^args\d+$/.test(k)).flatMap(([, v]) => v as { type: string; name: string; options?: [string, string][] }[]);
    for (const [name, value] of Object.entries(b.fields ?? {})) {
      const arg = args.find((a) => a.name === name);
      if (!arg) problems.push(`${b.type}: no field ${name}`);
      else if (arg.type === "field_dropdown" && !arg.options!.some(([, v]) => v === value)) problems.push(`${b.type}.${name}: „${value}” is not an option`);
    }
    for (const input of Object.keys(b.inputs ?? {})) if (!args.some((a) => a.name === input)) problems.push(`${b.type}: no input ${input}`);
  }
  return problems;
}

describe("plan ↔ blocks", () => {
  it.each(PLANS)("%s keeps its meaning after a trip through blocks", (file) => {
    const text = readFileSync(file, "utf8");
    const plan = load(text);
    const applied = applyBlocks(text, plan.workspace);
    expect(applied.issues).toEqual([]);
    expect(meaning(applied.yaml)).toEqual(meaning(text));
    // A second trip changes nothing: the written form is stable.
    expect(applyBlocks(applied.yaml, load(applied.yaml).workspace).yaml).toBe(applied.yaml);
  });

  it.each(PLANS)("%s: every block and toolbox entry is something Blockly can show", (file) => {
    const plan = load(readFileSync(file, "utf8"));
    expect(invalidFields(plan.defs, all(plan.workspace))).toEqual([]);
    const entries = plan.toolbox.contents.flatMap((c) => c.contents.flatMap((item) => [...walk(item as BlockState)]));
    expect(invalidFields(plan.defs, entries)).toEqual([]);
  });

  it("leaves comments and the other sections as they were", () => {
    const text = readFileSync("docs/dsl/orlik.yaml", "utf8");
    const { yaml } = applyBlocks(text, load(text).workspace);
    expect(yaml).toContain("# Gra za darmo z limitem tygodniowym");
    expect(yaml).toContain("Kod do bramy: {{ @code(ticket.code) }}");
    expect(yaml).toContain("- booking.reject: { reason: \"Wykorzystałeś limit {{ weekly_limit }} darmowych rezerwacji w tym tygodniu.\" }");
  });

  it("shows names the plan uses but does not declare, so a broken plan still opens", () => {
    const text = [
      "rules:",
      "  - name: Literówka",
      "    when: brama.opned",
      "    if: pogoda.levle >= 2",
      "    do:",
      "      - brama.zamknij",
      "      - set: { ticket.kod: 1 }",
    ].join("\n");
    const plan = load(text);
    expect(invalidFields(plan.defs, all(plan.workspace))).toEqual([]);
    expect(applyBlocks(text, plan.workspace).yaml).toBe(`${text}\n`);
  });
});

describe("what blocks cannot show", () => {
  it.each([
    ["a syntax error", "rules: [", 1, "Błąd składni YAML"],
    ["a plan that is a list", "- a\n- b", 1, "mapą sekcji"],
    ["rules as a map", "rules:\n  a: 1", 2, "lista reguł"],
    ["a broken condition", "rules:\n  - name: X\n    when: booking.ended\n    if: limit >\n    do: [admin.notify]", 4, "Wyrażenie: Wyrażenie urywa się"],
    ["an unknown rule option", "rules:\n  - name: X\n    when: booking.ended\n    priority: 2\n    do: [admin.notify]", 4, "nie ma opcji „priority”"],
    ["a step that is a number", "rules:\n  - name: X\n    when: booking.ended\n    do:\n      - 5", 5, "Krok: metoda"],
    ["a call on a property", "rules:\n  - name: X\n    when: booking.ended\n    do:\n      - booking.start.move", 5, "jednego obiektu"],
    ["arguments as a list", "rules:\n  - name: X\n    when: booking.ended\n    do:\n      - booking.cancel: [1]", 5, "mapę"],
    ["a form field without type", "actions:\n  a:\n    label: A\n    ask:\n      x: tekst\n    do: [admin.notify]", 5, "Pole formularza"],
    ["a broken choose branch", "rules:\n  - name: X\n    when: booking.ended\n    do:\n      - choose:\n          - if: true\n            then: []", 6, "Gałąź"],
    ["a list where a condition goes", "rules:\n  - name: X\n    when: booking.ended\n    if: [1]\n    do: [admin.notify]", 4, "lista albo mapa"],
    ["do that is not a list", "rules:\n  - name: X\n    when: booking.ended\n    do: 5", 4, "lista kroków"],
    ["an if step with an unknown option", "rules:\n  - name: X\n    when: booking.ended\n    do:\n      - if: true\n        then: []", 6, "nie ma opcji „then”"],
    ["a step with two names", "rules:\n  - name: X\n    when: booking.ended\n    do:\n      - { admin.notify: {}, dispatcher.alert: {} }", 5, "jedną nazwę"],
    ["set without a map", "rules:\n  - name: X\n    when: booking.pricing\n    do:\n      - set: 5", 5, "set:"],
    ["choose without a list", "rules:\n  - name: X\n    when: booking.ended\n    do:\n      - choose: 5", 5, "choose:"],
    ["wait with an unknown option", "rules:\n  - name: X\n    when: booking.ended\n    do:\n      - wait: { for: 5m }", 5, "wait:"],
    ["a step that does not parse", "rules:\n  - name: X\n    when: booking.ended\n    do:\n      - brama otworz", 5, "obiekt.metoda"],
    ["a rule that is not a map", "rules:\n  - 5", 2, "Reguła:"],
    ["actions as a list", "actions:\n  - a", 2, "mapa nazwa"],
    ["an action that is not a map", "actions:\n  a: 1", 2, "Akcja:"],
    ["an unknown action option", "actions:\n  a:\n    label: A\n    icon: x\n    do: [admin.notify]", 4, "nie ma opcji „icon”"],
    ["a form that is not a map", "actions:\n  a:\n    ask: 5\n    do: [admin.notify]", 3, "ask:"],
  ])("%s points at the line to fix", (_, text, line, message) => {
    const plan = planBlocks(text);
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.line).toBe(line);
    expect(plan.message).toContain(message);
  });
});

describe("editing blocks", () => {
  const BASE = readFileSync("docs/dsl/orlik.yaml", "utf8");

  it("an empty slot is reported on its block and keeps the plan from compiling", () => {
    const plan = load(BASE);
    const cmp = find(plan.workspace, (b) => b.type === "e_cmp");
    delete cmp.inputs!.R;
    const applied = applyBlocks(BASE, plan.workspace);
    expect(applied.issues).toEqual([{ blockId: cmp.id, message: "Uzupełnij puste pole: prawa strona.", severity: "error" }]);
    expect(compileDsl(applied.yaml).ok).toBe(false);
  });

  it("a block left outside any rule is a warning and is not written", () => {
    const plan = load(BASE);
    plan.workspace.blocks.blocks.push({ type: "c_brama", id: "loose", fields: { METHOD: "lock" } });
    const applied = applyBlocks(BASE, plan.workspace);
    expect(applied.issues).toEqual([{ blockId: "loose", message: expect.stringContaining("nie trafi do planu"), severity: "warning" }]);
    expect(meaning(applied.yaml)).toEqual(meaning(BASE));
  });

  it("compiler errors land on the step that caused them", () => {
    const plan = load(BASE);
    const step = find(plan.workspace, (b) => b.type === "c_reflektory");
    step.fields!.METHOD = "blink";
    const applied = applyBlocks(BASE, plan.workspace);
    const result = compileDsl(applied.yaml);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    const issues = blockIssues(applied, result.errors);
    expect(issues).toContainEqual({ blockId: step.id, message: expect.stringContaining("Brak metody „blink”"), severity: "error" });
  });

  it("errors outside rules and actions stay with the text", () => {
    const text = BASE.replace("payment: przelewy24", "payment: bitcoin");
    const applied = applyBlocks(text, load(text).workspace);
    const result = compileDsl(applied.yaml);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(blockIssues(applied, result.errors)).toEqual([]);
  });

  it("builds every step kind from scratch", () => {
    const rule: BlockState = {
      type: "r_every", id: "r", fields: { NAME: "Poranek", DAY: "weekday", TIME: "06:30" },
      inputs: {
        DO: { block: {
          type: "s_choose", id: "c",
          inputs: {
            BRANCHES: { block: { type: "s_branch", inputs: {
              COND: { block: { type: "e_ref", fields: { PATH: "liga.active" } } },
              DO: { block: { type: "c_brama", fields: { METHOD: "hold_open" } } },
            } } },
            ELSE: { block: { type: "s_wait", fields: { DURATION: "5m" }, next: { block: { type: "s_wait_until", inputs: { UNTIL: { block: { type: "e_ref", fields: { PATH: "sunset" } } } } } } } },
          },
          next: { block: {
            type: "s_bulk", fields: { METHOD: "cancel" },
            inputs: {
              FILTERS: { block: { type: "a_expr", fields: { NAME: "space" }, inputs: { VALUE: { block: { type: "e_ref", fields: { PATH: "boisko" } } } },
                next: { block: { type: "a_expr", fields: { NAME: "date" }, inputs: { VALUE: { block: { type: "e_ref", fields: { PATH: "today" } } } } } } } },
              ARGS: { block: { type: "a_expr", fields: { NAME: "refund" }, inputs: { VALUE: { block: { type: "e_num", fields: { VALUE: "100%" } } } },
                next: { block: { type: "a_text", fields: { NAME: "reason", TEXT: "Mecz ligi" } } } } },
            },
          } },
        } },
      },
    };
    const action: BlockState = {
      type: "r_action", id: "a", fields: { NAME: "zamknij", LABEL: "Zamknij teraz", WHO: "staff" },
      inputs: {
        ASK: { block: { type: "a_ask", fields: { NAME: "powod", TYPE: "select", LABEL: "Powód", OPTIONS: "awaria, impreza" } } },
        DO: { block: { type: "s_if", inputs: {
          COND: { block: { type: "e_logic", fields: { OP: "or" }, inputs: {
            L: { block: { type: "e_not", inputs: { ARG: { block: { type: "e_ref", fields: { PATH: "brama.is_open" } } } } } },
            R: { block: { type: "e_cmp", fields: { OP: "in" }, inputs: {
              L: { block: { type: "e_ref", fields: { PATH: "input.powod" } } },
              R: { block: { type: "e_list", inputs: { ITEMS: { block: { type: "e_item", inputs: { VALUE: { block: { type: "e_text", fields: { VALUE: "awaria" } } } } } } } } },
            } } },
          } } },
          DO: { block: { type: "c_brama", fields: { METHOD: "lock" } } },
          ELSE: { block: { type: "c_dispatcher", fields: { METHOD: "alert" }, inputs: { ARGS: { block: { type: "a_text", fields: { NAME: "text", TEXT: "Brama: {{ input.powod }}" } } } } } },
        } } },
      },
    };
    const text = readFileSync("docs/dsl/orlik.yaml", "utf8").split("\nactions:")[0];
    const applied = applyBlocks(text, { blocks: { languageVersion: 0, blocks: [rule, action] } });
    expect(applied.issues).toEqual([]);
    expect(applied.yaml).toContain([
      "rules:",
      "  - name: Poranek",
      "    when: every weekday 06:30",
      "    do:",
      "      - choose:",
      "          - if: liga.active",
      "            do:",
      "              - brama.hold_open",
      "          - else:",
      "              - wait: 5m",
      "              - wait: { until: sunset }",
      "      - bookings.where(space = boisko, date = today).cancel: { refund: 100%, reason: Mecz ligi }",
      "actions:",
      "  zamknij:",
      "    label: Zamknij teraz",
      "    who: staff",
      "    ask:",
      "      powod: { type: select, label: Powód, options: [ awaria, impreza ] }",
      "    do:",
      "      - if: not brama.is_open or input.powod in [\"awaria\"]",
      "        do:",
      "          - brama.lock",
      "        else:",
      "          - dispatcher.alert: { text: \"Brama: {{ input.powod }}\" }",
    ].join("\n"));
    expect(compileDsl(applied.yaml).ok).toBe(true);
    // And back: the generated plan opens as the same blocks.
    expect(applyBlocks(applied.yaml, load(applied.yaml).workspace).yaml).toBe(applied.yaml);
  });

  it("duplicate action names and unnamed arguments are refused on their blocks", () => {
    const a = (id: string): BlockState => ({ type: "r_action", id, fields: { NAME: "x", LABEL: "X", WHO: "admin" }, inputs: { DO: { block: {
      type: "c_admin", fields: { METHOD: "notify" }, inputs: { ARGS: { block: { type: "a_text", id: `${id}-arg`, fields: { NAME: "_", TEXT: "hej" } } } },
    } } } });
    const applied = applyBlocks("", { blocks: { languageVersion: 0, blocks: [a("one"), a("two")] } });
    expect(applied.issues).toEqual([
      { blockId: "one-arg", message: "Argument kroku musi mieć nazwę.", severity: "error" },
      { blockId: "two-arg", message: "Argument kroku musi mieć nazwę.", severity: "error" },
      { blockId: "two", message: expect.stringContaining("już istnieje"), severity: "error" },
    ]);
  });
});

/** A broken plan with odd declarations and every expression form; it must still open as blocks. */
const ODD = [
  "devices:",
  "  dziwne: 5",
  "  czujnik: { type: sensor, driver: sim }",
  "  lampa: { type: light, driver: sim }",
  "extra_schedules:",
  "  goly: 1",
  "  liga: { label: \"\" }",
  "extra_fields:",
  "  pole: 3",
  "webhooks:",
  "  wyjscie: 7",
  "  hak: { receive: { level: number } }",
  "  zly: { receive: 5 }",
  "  posli: { request: POST https://example.pl/x }",
  "actions:",
  "  a:",
  "    ask:",
  "      x: { type: select, options: [jeden, dwa] }",
  "      y: {}",
  "    do:",
  "      - a.run",
  "rules:",
  "  - name: Bez kroków",
  "    when: booking.ended",
  "  - do:",
  "      - dziwne.zrob",
  "  - name: Wszystko",
  "    when: 30m after booking",
  "    if: not (-limit < 2) and [1, x.y] != null or f(1, a = 2).z == true and 't' in bookings.where(space = hala) and (start + 1h).day in 1..5",
  "    do:",
  "      - set: { price: 1 }",
  "      - wait: 5m",
  "      - wait:",
  "      - lampa.on: { level: 50 }",
  "      - booking.cancel: { refund: 1, reason: 5 }",
  "      - nieznany.zrob: { tekst: Ala ma kota, liczba: 3 }",
  "      - bookings.where(space = hala).zrob",
  "      - if: hak.level > 1",
  "        do: [lampa.off]",
  "        else: [lampa.on]",
].join("\n");
const messages = (text: string) => { const r = compileDsl(text); return r.ok ? [] : r.errors.map((e) => e.message).sort(); };

describe("odd plans", () => {
  it("a broken plan with odd declarations still opens, and blocks keep every problem it had", () => {
    const plan = load(ODD);
    expect(invalidFields(plan.defs, all(plan.workspace))).toEqual([]);
    const applied = applyBlocks(ODD, plan.workspace);
    expect(applied.issues).toEqual([]);
    expect(messages(applied.yaml)).toEqual(messages(ODD));
    expect(applyBlocks(applied.yaml, load(applied.yaml).workspace).yaml).toBe(applied.yaml);
    expect(applied.yaml).toContain("if: not -limit < 2 and [1, x.y] != null or f(1, a = 2).z == true and \"t\" in bookings.where(space = hala) and (start + 1h).day in 1..5");
  });

  it("an empty plan opens as an empty workspace", () => {
    expect(load("").workspace.blocks.blocks).toEqual([]);
  });

  it("wrong or empty blocks are refused on the block, and the text never pretends they are fine", () => {
    const rule: BlockState = {
      type: "r_relative", id: "r", fields: { NAME: "X", AMOUNT: "1h", DIR: "before" },
      inputs: {
        IF: { block: { type: "c_admin", id: "not-a-value", fields: { METHOD: "notify" } } },
        DO: { block: {
          type: "e_num", id: "not-a-step", fields: { VALUE: "1" },
          next: { block: { type: "c_booking", id: "cancel", fields: { METHOD: "cancel" }, inputs: { ARGS: { block: {
            type: "a_expr", id: "first", fields: { NAME: "refund" }, inputs: { VALUE: { block: { type: "e_num", id: "empty", fields: { VALUE: " " } } } },
            next: { block: { type: "a_expr", id: "again", fields: { NAME: "refund" }, inputs: { VALUE: { block: { type: "e_num", fields: { VALUE: "1" } } } } } },
          } } } } },
        } },
      },
    };
    const applied = applyBlocks("", { blocks: { languageVersion: 0, blocks: [rule] } });
    expect(applied.issues).toEqual([
      { blockId: "not-a-value", message: "Ten blok nie jest wartością.", severity: "error" },
      { blockId: "not-a-step", message: "Ten blok nie jest krokiem.", severity: "error" },
      { blockId: "empty", message: expect.stringContaining("Wpisz liczbę"), severity: "error" },
      { blockId: "again", message: "Argument „refund” jest już podany.", severity: "error" },
    ]);
    expect(applied.yaml).toContain("when: 1h before booking");
    expect(compileDsl(applied.yaml).ok).toBe(false);
  });

  it("refuses to write into text it could not read", () => {
    expect(() => applyBlocks("rules: [", { blocks: { languageVersion: 0, blocks: [] } })).toThrow();
  });

  it("an error inside an argument lands on that argument, even next to another one on the same line", () => {
    const text = readFileSync("docs/dsl/orlik.yaml", "utf8");
    const plan = load(text);
    // Burza: bookings.where(…).cancel: { refund: 100%, reason: … } — two arguments, one line.
    const bulk = find(plan.workspace, (b) => b.type === "s_bulk");
    const reason = [...walk(bulk.inputs!.ARGS.block)].find((b) => b.fields?.NAME === "reason")!;
    reason.fields!.TEXT = "{{ nieznane.pole }}";
    const applied = applyBlocks(text, plan.workspace);
    const result = compileDsl(applied.yaml);
    if (result.ok) throw new Error("expected errors");
    expect(blockIssues(applied, result.errors)).toEqual([{ blockId: reason.id, message: "Nieznana nazwa „nieznane”.", severity: "error" }]);
  });
});

describe("writing values", () => {
  const rule = (steps: BlockState): Workspace => ({ blocks: { languageVersion: 0, blocks: [{ type: "r_event", fields: { NAME: "X", WHEN: "booking.ended" }, inputs: { DO: { block: steps } } }] } });
  const num = (v: string): BlockState => ({ type: "e_num", fields: { VALUE: v } });

  it("numbers and yes/no stay plain YAML values; text in a filter becomes a quoted string", () => {
    const { yaml, issues } = applyBlocks("", rule({
      type: "s_if", inputs: {
        COND: { block: { type: "e_const", fields: { VALUE: "true" } } },
        DO: { block: { type: "c_admin", fields: { METHOD: "notify" }, inputs: { ARGS: { block: { type: "a_expr", fields: { NAME: "text" }, inputs: { VALUE: { block: num("50") } } } } } } },
      },
      next: { block: { type: "s_wait_until", inputs: { UNTIL: { block: { type: "e_where", fields: { PROP: "any" }, inputs: { FILTERS: { block: { type: "a_text", fields: { NAME: "status", TEXT: "paid" } } } } } } } } },
    }));
    expect(issues).toEqual([]);
    expect(yaml).toContain([
      "      - if: true",
      "        do:",
      "          - admin.notify: { text: 50 }",
      "      - wait: { until: bookings.where(status = \"paid\").any }",
    ].join("\n"));
  });

  it("an argument left empty stays missing, so the compiler still reports it", () => {
    const text = ["rules:", "  - name: X", "    when: booking.ended", "    do:", "      - booking.cancel: { refund: 50%, reason: }", ""].join("\n");
    const plan = load(text);
    const applied = applyBlocks(text, plan.workspace);
    const empty = find(plan.workspace, (b) => b.fields?.NAME === "reason");
    expect(applied.issues).toEqual([{ blockId: empty.id, message: "Uzupełnij argument „reason”.", severity: "error" }]);
    expect(applied.yaml).toContain("- booking.cancel: { refund: 50%, reason: null }");
    expect(messages(applied.yaml)).toEqual(messages(text));
    expect(messages(text)).toContain("Brakuje tekstu.");
  });
});

describe("in real Blockly", () => {
  it.each([...PLANS, "odd"])("%s loads, saves and writes back the same plan", { timeout: 60_000 }, async (file) => {
    const Blockly = await import("blockly/core");
    const text = file === "odd" ? ODD : readFileSync(file, "utf8");
    const plan = load(text);
    for (const def of plan.defs) delete Blockly.Blocks[def.type];
    Blockly.common.defineBlocksWithJsonArray(plan.defs);
    const ws = new Blockly.Workspace();
    const shelf = new Blockly.Workspace();
    // Blockly warns (and drops the value) when a block does not fit its definition.
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      Blockly.serialization.workspaces.load(plan.workspace, ws);
      for (const category of plan.toolbox.contents) for (const item of category.contents) Blockly.serialization.blocks.append(item as never, shelf);
      expect(warn).not.toHaveBeenCalled();
    } finally { warn.mockRestore(); }
    const saved = ws.getTopBlocks(true).map((b) => Blockly.serialization.blocks.save(b) as BlockState);
    expect(applyBlocks(text, { blocks: { languageVersion: 0, blocks: saved } }).yaml).toBe(applyBlocks(text, plan.workspace).yaml);
    ws.dispose();
    shelf.dispose();
  });
});
