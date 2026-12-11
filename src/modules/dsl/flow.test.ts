import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compileDsl } from "./compile";
import { applyFlowEdit, describeTrigger, planFlow, type FlowGraph } from "./flow";

const demo = (name: string) => readFileSync(`plans/demo/${name}.yaml`, "utf8");
const flows = (yaml: string) => { const f = planFlow(yaml); if (!f.ok) throw new Error(f.message); return f; };
const byTitle = (g: FlowGraph) => g.nodes.map((n) => [n.title, n.col, n.row]);

const PLAN = `# komentarz zostaje
spaces:
  boisko: { slot: 60m, devices: [brama], sell: { residents: {} } }
devices:
  brama: { type: lock, driver: sim, accepts: pin }
webhooks:
  pogoda: { receive: { poziom: number } }
rules:
  - name: Burza
    when: pogoda.received
    if: pogoda.poziom >= 2
    do:
      - bookings.where(date = today).cancel: { refund: 100%, reason: Burza }
      - if: pogoda.poziom >= 3
        do:
          - brama.lock
        else: []
      - dispatcher.notify: { text: "Burza" }
`;

describe("planFlow", () => {
  it("reads a rule as trigger → condition → steps, with branches and an end slot", () => {
    const [burza] = flows(PLAN).flows;
    expect(burza).toMatchObject({ kind: "rule", name: "Burza", summary: "Webhook pogoda: przyszły dane" });
    expect(byTitle(burza)).toEqual([
      ["Webhook pogoda: przyszły dane", 0, 0], ["Jeśli", 1, 0], ["Wybrane rezerwacje: odwołaj", 2, 0],
      ["Jeśli", 3, 0], ["Brama: zamknij", 4, 0], ["Dyspozytor: powiadom", 5, 0],
    ]);
    const edge = (from: string, to: string) => burza.edges.find((e) => e.from === from && e.to === to);
    expect(edge("rules.0:if", "rules.0.do.0")).toMatchObject({ label: "tak" });
    expect(edge("rules.0.do.1", "rules.0.do.1.do.0")).toMatchObject({ label: "tak" });
    expect(edge("rules.0.do.1.do.0", "rules.0.do.2")).toBeDefined(); // branch merges into the next step
    expect(burza.slots.map((s) => [s.id, s.col, s.row])).toEqual([["slot:rules.0.do.1.else", 4, 1], ["slot:rules.0.do:end", 6, 0]]);
    expect(edge("rules.0.do.1", "slot:rules.0.do.1.else")).toMatchObject({ label: "nie" });
  });

  it("gives every step its parameters with YAML paths and catalog labels", () => {
    const cancel = flows(PLAN).flows[0].nodes.find((n) => n.code === "bookings.where(date = today).cancel")!;
    expect(cancel.params).toEqual([
      { name: "refund", label: "Zwrot", kind: "expr", required: false, value: "100%", path: ["rules", 0, "do", 0, "bookings.where(date = today).cancel", "refund"] },
      { name: "reason", label: "Powód", kind: "text", required: false, value: "Burza", path: ["rules", 0, "do", 0, "bookings.where(date = today).cancel", "reason"] },
    ]);
    expect(cancel).toMatchObject({ category: "booking", lines: [13, 13], list: { path: ["rules", 0, "do"], index: 1 } });
  });

  it("reads actions as flows started by a button", () => {
    const [, action] = flows(demo("sala-husarska")).flows;
    expect(action).toMatchObject({ kind: "action", name: "Wejdź na salę", summary: "Przycisk w wiadomości dla klienta" });
    expect(action.nodes.map((n) => n.title)).toEqual(["Wejdź na salę", "Wejscie boczne: otwórz", "Czekaj", "Szatnia: otwórz", "Drzwi sali: otwórz"]);
  });

  it("opens every demo plan and offers the plan's own devices in the palette", () => {
    for (const file of readdirSync("plans/demo").filter((f) => f.endsWith(".yaml") && f !== "cms.yaml")) {
      const result = planFlow(readFileSync(`plans/demo/${file}`, "utf8"));
      expect(result.ok, file).toBe(true);
    }
    const palette = flows(PLAN).palette.flatMap((g) => g.items.map((i) => i.code));
    expect(palette).toEqual(expect.arrayContaining(["brama.open", "boisko.block", "customer.notify", "if", "wait"]));
  });

  it("refuses YAML syntax errors with a position", () => {
    expect(planFlow("rules:\n  - name: [x\n")).toMatchObject({ ok: false, line: expect.any(Number) });
    expect(planFlow("- a\n- b\n")).toMatchObject({ ok: false, message: expect.stringContaining("mapą") });
  });
});

describe("applyFlowEdit", () => {
  it("sets arguments, promotes plain steps and keeps comments", () => {
    let yaml = applyFlowEdit(PLAN, { op: "set", path: ["rules", 0, "do", 1, "do", 0, "brama.lock", "reason"], value: "x" });
    expect(yaml).toContain("# komentarz zostaje");
    expect(yaml).toContain("- brama.lock: { reason: x }");
    yaml = applyFlowEdit(yaml, { op: "set", path: ["rules", 0, "do", 0, "bookings.where(date = today).cancel", "refund"], value: "50%" });
    expect(yaml).toContain("refund: 50%");
    yaml = applyFlowEdit(yaml, { op: "set", path: ["rules", 0, "do", 0, "bookings.where(date = today).cancel", "reason"], value: "" });
    expect(yaml).toContain("cancel: { refund: 50% }");
  });

  it("inserts palette steps with empty required arguments, removes steps and adds rules and actions", () => {
    let yaml = applyFlowEdit(PLAN, { op: "insert", list: ["rules", 0, "do"], index: 3, code: "boisko.block" });
    expect(yaml).toContain('- boisko.block: { reason: "" }');
    yaml = applyFlowEdit(yaml, { op: "insert", list: ["rules", 0, "do", 1, "else"], index: 0, code: "brama.open" });
    expect(yaml).toMatch(/else:\n\s+- brama\.open/);
    yaml = applyFlowEdit(yaml, { op: "remove", path: ["rules", 0, "do", 2] });
    expect(yaml).not.toContain("dispatcher.notify");
    yaml = applyFlowEdit(yaml, { op: "add-rule", name: "Nowa reguła" });
    yaml = applyFlowEdit(yaml, { op: "add-action", name: "Otwórz bramę", label: "Otwórz bramę" });
    expect(compileDsl(yaml).ok).toBe(false); // empty required fields are left for the check to point at
    expect(flows(yaml).flows.map((f) => f.name)).toEqual(["Burza", "Nowa reguła", "Otwórz bramę"]);
    expect(yaml).toContain("otworz_brame:");
  });

  it("builds control steps that compile", () => {
    for (const code of ["if", "choose", "wait"]) {
      const yaml = applyFlowEdit(PLAN, { op: "insert", list: ["rules", 0, "do"], index: 0, code });
      expect(compileDsl(yaml).ok, code).toBe(true);
    }
  });

  it("refuses to edit a plan with YAML syntax errors", () => {
    expect(() => applyFlowEdit("a: [", { op: "remove", path: ["a"] })).toThrow("YAML");
  });
});

it("describes triggers in Polish", () => {
  expect(describeTrigger("booking.ended")).toBe("Koniec rezerwacji");
  expect(describeTrigger("liga.started")).toBe("Liga: się zaczyna");
  expect(describeTrigger("2h before booking")).toBe("2 h przed rezerwacją");
  expect(describeTrigger("every day 06:30")).toBe("Codziennie o 06:30");
  expect(describeTrigger("")).toBe("Brak zdarzenia");
});

const ALL = `spaces:
  hala: { label: Duża hala, slot: 60m, devices: [furtka, lampa, dziwne], sell: { residents: {} } }
devices:
  furtka: { type: lock, driver: sim, accepts: pin }
  lampa: { type: light, driver: sim }
  dziwne: { type: teleport, driver: sim }
  bez_typu: 7
webhooks:
  sprzatanie: { request: { url: "https://x.pl" } }
  pogoda: { receive: { poziom: number } }
extra_schedules:
  liga: { label: Liga szkolna, owner: school }
  turniej: 5
actions:
  wejscie: { label: Wejdź, who: customer, do: [furtka.open] }
  reset: { who: admin, do: [] }
  zle: 5
messages:
  po_meczu: { body: "x" }
rules:
  - 7
  - when: liga.started
    do:
      - choose:
          - if: booking.starts_in < 3h
            do: [ { set: { price: price * 0.7, booking.note: "\\"a\\"" } } ]
          - 5
          - else: [ { wait: { until: now + 1h } } ]
      - choose: []
      - set: 5
      - wait: 30s
      - lampa.on: { level: 80, extra: { a: 1 } }
      - lampa.on: 5
      - dziwne.zap
      - hala.block: { reason: Mecz }
      - sprzatanie.send
      - wejscie.run
      - bookings.where(date = today).first.cancel
      - "furtka.open("
      - facility.name
      - ghost.boo
      - customer.notify: { message: po_meczu }
      - 42
      - { a: 1, b: 2 }
  - name: Pusta
    when: turniej.ended
    do: []
  - name: Webhook
    when: sprzatanie.sent
`;

describe("planFlow on every kind of step and section", () => {
  const f = flows(ALL);
  const rule = f.flows.find((g) => g.path.join(".") === "rules.1")!;
  const titles = rule.nodes.map((n) => n.title);

  it("names every step and keeps unknown ones visible", () => {
    expect(titles).toEqual([
      "Liga szkolna: się zaczyna", "Wybierz", "Ustaw wartość", "Czekaj", "Wybierz", "Ustaw wartość", "Czekaj",
      "Lampa: włącz", "Lampa: włącz", "dziwne.zap", "Hala: zablokuj termin", "Webhook sprzatanie: wyślij", "Wejdź: uruchom",
      "bookings.where(date = today).first.cancel", "furtka.open(", "facility.name", "ghost.boo", "Klient: wyślij wiadomość", "Nieznany krok", "Nieznany krok",
    ]);
    const choose = rule.nodes.find((n) => n.kind === "choose")!;
    expect(choose.params.map((p) => p.label)).toEqual(["Gałąź 1"]);
    expect(rule.edges.filter((e) => e.from === choose.id).map((e) => e.label)).toEqual(["booking.starts_in < 3h", undefined, "inaczej"]);
    const set = rule.nodes.find((n) => n.kind === "set")!;
    expect(set.params.map((p) => [p.name, p.value])).toEqual([["price", "price * 0.7"], ["booking.note", "\"a\""]]);
    expect(rule.nodes.filter((n) => n.kind === "wait").map((n) => n.subtitle)).toEqual(["do now + 1h", "30s"]);
    const lamp = rule.nodes.find((n) => n.code === "lampa.on")!;
    expect(lamp.params.map((p) => [p.name, p.value])).toEqual([["level", "80"], ["extra", "{\"a\":1}"]]);
    expect(rule.nodes.find((n) => n.code === "customer.notify")!.params[0]).toMatchObject({ kind: "message", value: "po_meczu" });
  });

  it("describes triggers of schedules, webhooks and empty rules, and reads actions", () => {
    expect(f.flows.map((g) => [g.kind, g.name, g.summary])).toEqual([
      ["rule", "Reguła 2", "Liga szkolna: się zaczyna"], ["rule", "Pusta", "Turniej: się kończy"], ["rule", "Webhook", "Sprzatanie: sent"],
      ["action", "Wejdź", "Przycisk w wiadomości dla klienta"], ["action", "reset", "Przycisk w panelu obiektu"],
    ]);
    const empty = f.flows[1];
    expect(empty.slots).toEqual([{ id: "slot:rules.2.do", list: ["rules", 2, "do"], index: 0, col: 1, row: 0 }]);
    expect(f.flows[2].slots[0]).toMatchObject({ list: ["rules", 3, "do"] });
    expect(f.messages).toEqual(["ticket", "reminder", "cancelled", "po_meczu"]);
  });

  it("builds the palette from the plan", () => {
    const codes = f.palette.flatMap((g) => g.items.map((i) => i.code));
    expect(codes).toEqual(expect.arrayContaining(["hala.block", "furtka.open", "lampa.on", "sprzatanie.send", "wejscie.run"]));
    expect(codes.some((c) => c.startsWith("dziwne"))).toBe(false);
    expect(flows("").palette.map((g) => g.label)).toEqual(["Rezerwacje", "Wiadomości", "Sterowanie"]);
    expect(flows("").flows).toEqual([]);
  });

  it("writes numbers and booleans as values, args into maps, and new actions with unique names", () => {
    let yaml = applyFlowEdit(ALL, { op: "set", path: ["rules", 1, "do", 5, "lampa.on", "level"], value: "50" });
    expect(yaml).toContain("- lampa.on: { level: 50 }");
    yaml = applyFlowEdit(yaml, { op: "set", path: ["rules", 1, "do", 4, "lampa.on", "extra"], value: "true" });
    expect(yaml).toMatch(/level: 80, extra: true/);
    yaml = applyFlowEdit(yaml, { op: "set", path: ["rules", 2, "name"], value: "Krótka" });
    expect(yaml).toContain("name: Krótka");
    yaml = applyFlowEdit(yaml, { op: "insert", list: ["rules", 3, "do"], index: 9, code: "furtka.open" });
    expect(yaml).toMatch(/name: Webhook\n\s+when: sprzatanie.sent\n\s+do:\n\s+- furtka.open/);
    yaml = applyFlowEdit(yaml, { op: "insert", list: ["rules", 3, "do"], index: 0, code: "set" });
    expect(yaml).toMatch(/- set:\n\s+booking.note: '""'\n\s+- furtka.open/);
    yaml = applyFlowEdit(yaml, { op: "add-action", name: "Wejście", label: "Wejście" });
    yaml = applyFlowEdit(yaml, { op: "add-action", name: "wejscie", label: "Jeszcze raz" });
    yaml = applyFlowEdit(yaml, { op: "add-action", name: "!!!", label: "Bez nazwy" });
    expect(yaml).toMatch(/wejscie_2:[\s\S]*wejscie_3:[\s\S]*akcja:/);
    expect(applyFlowEdit("rules: []\n", { op: "add-action", name: "Ąę", label: "x" })).toContain("actions:\n  ae:");
  });

  it("promotes a step whose arguments are not a map", () => {
    const yaml = applyFlowEdit(ALL, { op: "set", path: ["rules", 1, "do", 5, "lampa.on", "level"], value: "50" });
    expect(yaml).not.toContain("lampa.on: 5");
    expect(applyFlowEdit("rules:\n  - do: [a]\n", { op: "set", path: ["x"], value: "1" })).toContain("x: 1");
  });
});

describe("planFlow on half-written plans", () => {
  const HALF = `devices:
  stara: { driver: sim }
actions:
  bez: { do: [] }
rules:
  - do:
      - bez.run
      - if:
        do: []
      - choose: [{ do: [stara.open] }, { else: [] }]
      - wait:
      - stara.open: { kolor: zielony }
`;

  it("reads steps with missing parts and still lays them out", () => {
    const f = flows(HALF);
    const [rule, action] = f.flows;
    expect(rule.summary).toBe("Brak zdarzenia");
    expect(rule.nodes[0]).toMatchObject({ title: "Brak zdarzenia", subtitle: "Ustaw zdarzenie" });
    expect(rule.nodes.map((n) => [n.title, n.subtitle])).toEqual([
      ["Brak zdarzenia", "Ustaw zdarzenie"], ["Bez: uruchom", "bez.run"], ["Jeśli", ""], ["Wybierz", "2 gałęzi, pierwsza pasująca"],
      ["stara.open", "stara.open"], ["Czekaj", ""], ["stara.open", "kolor: zielony"],
    ]);
    expect(rule.nodes.at(-1)!.params).toEqual([{ name: "kolor", label: "kolor", kind: "expr", required: false, value: "zielony", path: ["rules", 0, "do", 4, "stara.open", "kolor"] }]);
    expect(rule.edges.filter((e) => e.from === "rules.0.do.2").map((e) => e.label)).toEqual([undefined, "inaczej"]);
    expect(action).toMatchObject({ name: "bez", summary: "Przycisk w panelu obiektu" });
  });

  it("describes relative and repeating triggers", () => {
    expect(describeTrigger("15m after booking")).toBe("15 min po rezerwacji");
    expect(describeTrigger("1d before booking")).toBe("1 dni przed rezerwacją");
    expect(describeTrigger("every friday 18:00")).toBe("W piątki o 18:00");
    expect(describeTrigger("every month 08:00")).toBe("month o 08:00");
  });

  it("inserts unknown steps as they are, into an empty plan too", () => {
    expect(applyFlowEdit("", { op: "insert", list: ["rules", 0, "do"], index: 0, code: "cos.nowego" })).toContain("- cos.nowego");
    expect(applyFlowEdit(HALF, { op: "insert", list: ["rules", 0, "do"], index: 0, code: "stara.zap" })).toMatch(/do:\n {6}- stara.zap\n {6}- bez.run/);
  });

  it("rewrites the whole plan when a section disappears, and keeps multi-line text valid", () => {
    expect(applyFlowEdit(HALF, { op: "remove", path: ["rules"] })).not.toContain("rules");
    const yaml = applyFlowEdit(PLAN, { op: "set", path: ["rules", 0, "do", 2, "dispatcher.notify", "text"], value: "Burza\nZamknij boisko" });
    const step = flows(yaml).flows[0].nodes.find((n) => n.code === "dispatcher.notify")!;
    expect(step.params.find((p) => p.name === "text")!.value).toBe("Burza\nZamknij boisko");
    expect(yaml).toContain("# komentarz zostaje");
  });
});
