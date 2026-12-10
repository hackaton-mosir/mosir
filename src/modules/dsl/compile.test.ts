import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compileDsl, parseCurl } from "./compile";

const base = `spaces:
  hala:
    slot: 90m
    devices: [furtka, drzwi, swiatlo]
    sell:
      residents: {}
devices:
  furtka:  { type: lock, driver: ttlock }
  drzwi:   { type: lock, driver: nuki, accepts: pin }
  swiatlo: { type: light, driver: shelly }
`;
const lineOf = (src: string, text: string) => src.split("\n").findIndex((l) => l.includes(text)) + 1;
function errors(src: string) {
  const result = compileDsl(src);
  expect(result.ok, JSON.stringify(result)).toBe(false);
  return result.ok ? [] : result.errors;
}
function expectError(src: string, needle: string, message: RegExp) {
  const found = errors(src).find((e) => message.test(e.message));
  expect(found, JSON.stringify(errors(src))).toBeDefined();
  expect(found!.line).toBe(lineOf(src, needle));
  return found!;
}

describe("facility DSL compiler", () => {
  it("compiles every example plan in the docs and the demo facilities", () => {
    const files = [
      ...readdirSync("docs/dsl").filter((f) => f.endsWith(".yaml")).map((f) => `docs/dsl/${f}`),
      ...readdirSync("plans/demo").filter((f) => f.endsWith(".yaml") && f !== "cms.yaml").map((f) => `plans/demo/${f}`),
    ];
    expect(files.length).toBeGreaterThanOrEqual(8);
    for (const file of files) {
      const result = compileDsl(readFileSync(file, "utf8"));
      expect(result.ok ? [] : result.errors, file).toEqual([]);
    }
  });

  it("compiles rules into triggers and steps", () => {
    const result = compileDsl(`${base}rules:
  - name: Sprzątanie
    when: booking.ended
    if: bookings.where(space = hala, date = today).count % 3 == 0
    do:
      - hala.block: { for: 30m, reason: Sprzątanie }
      - if: booking.weekday in [sat, sun]
        do:
          - swiatlo.off
        else:
          - wait: 5m
  - name: Rano
    when: every weekday 06:30
    do:
      - furtka.lock
`);
    if (!result.ok) throw new Error(JSON.stringify(result.errors));
    const [cleaning, morning] = result.model.rules;
    expect(cleaning.trigger).toEqual({ k: "event", object: "booking", event: "ended" });
    expect(cleaning.steps[0]).toMatchObject({ k: "call", target: "hala", method: "block", args: { for: "30m", reason: "Sprzątanie" } });
    expect(cleaning.steps[1]).toMatchObject({ k: "if", then: [{ k: "call", target: "swiatlo", method: "off" }], otherwise: [{ k: "wait", ms: 300_000 }] });
    expect(morning.trigger).toEqual({ k: "every", days: [1, 2, 3, 4, 5], time: "06:30" });
  });

  it("keeps facility identity out of the plan", () => {
    expectError(`facility:\n  name: Hala\n${base}`, "facility:", /CMS/);
    expectError(`dsl: 2\n${base}`, "dsl:", /wersji/);
  });

  it("points at a typo in a step with the line and column of the name", () => {
    const src = `${base}rules:\n  - name: X\n    when: booking.ended\n    do:\n      - furtak.open\n`;
    const e = expectError(src, "furtak.open", /Nieznana nazwa „furtak”/);
    expect(e.column).toBe(9);
  });

  it("knows which methods each device kind has", () => {
    expectError(`${base}rules:\n  - name: X\n    when: booking.ended\n    do:\n      - swiatlo.open\n`, "swiatlo.open", /Brak metody „open”.*on, off/);
  });

  it("refuses side effects in decisions and explains where to move them", () => {
    expectError(`${base}rules:\n  - name: X\n    when: booking.requested\n    do:\n      - furtka.open\n`, "furtka.open", /W decyzji/);
    expectError(`${base}rules:\n  - name: X\n    when: booking.ended\n    do:\n      - set: { price: price * 2 }\n`, "price: price", /tylko w: booking.pricing/);
  });

  it("knows what exists in which trigger", () => {
    expectError(`${base}rules:\n  - name: X\n    when: every day 06:00\n    if: booking.price > 0\n    do:\n      - furtka.lock\n`, "booking.price", /nie istnieje w tym miejscu \(harmonogram/);
    expectError(`${base}rules:\n  - name: X\n    when: booking.ended\n    if: booking.cena > 0\n    do:\n      - furtka.lock\n`, "booking.cena", /nie ma właściwości „cena”/);
  });

  it("lets customers trigger only their own booking and devices of their space", () => {
    const admin = `${base}actions:\n  zamknij:\n    label: Zamknij\n    who: admin\n    do:\n      - furtka.lock\n`;
    expectError(`${admin}messages:\n  ticket: "{{ @button(\\"Zamknij\\", zamknij) }}"\n`, "@button", /tylko akcje who: customer/);
    expectError(`${base}messages:\n  ticket: "{{ @link(furtka.lock) }}"\n`, "@link", /nie można dać klientowi/);
    const src = `${base}actions:\n  hurt:\n    label: X\n    who: customer\n    do:\n      - bookings.where(space = hala).cancel\n`;
    expectError(src, "bookings.where", /nie może zmieniać innych rezerwacji/);
  });

  it("accepts links to customer methods with arguments", () => {
    const result = compileDsl(`${base}messages:\n  ticket: "{{ @button(\\"Przedłuż\\", booking.extend(by = 30m)) }} {{ @qr(ticket.code) }}"\n`);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("checks templates: syntax with position, filters and embeds", () => {
    expectError(`${base}messages:\n  ticket: "Termin {{ booking.start | datum }}"\n`, "ticket:", /Nieznany filtr „datum”/);
    expectError(`${base}messages:\n  ticket:\n    body: |\n      Cześć\n      {% if booking.recurring %}seria\n`, "{% if", /Brakuje \{% endif %\}/);
    expectError(`${base}messages:\n  ticket: "{{ @mapa }}"\n`, "ticket:", /Nieznana wstawka @mapa/);
  });

  it("requires unique names across sections and refuses reserved ones", () => {
    expectError(base.replace("swiatlo: { type", "hala: { type").replace("drzwi, swiatlo]", "drzwi]"), "hala: { type", /już użyta/);
    expectError(`${base}extra_fields:\n  booking: { type: number, label: X }\n`, "booking: { type", /zarezerwowana/);
  });

  it("validates drivers against the kinds and codes they support", () => {
    expectError(base.replace("driver: shelly", "driver: shely"), "driver: shely", /nie jest zainstalowany/);
    expectError(base.replace("type: light, driver: shelly", "type: light, driver: ttlock"), "type: light", /nie obsługuje rodzaju „light”/);
    expectError(base.replace("driver: ttlock }", "driver: shelly, accepts: pin }"), "furtka:", /nie przyjmuje kodów pin/);
  });

  it("warns about bulk cancellations without a space and date filter", () => {
    const result = compileDsl(`${base}actions:\n  zamknij:\n    label: Zamknij\n    who: admin\n    do:\n      - bookings.where(group = clubs).cancel: { refund: 100% }\n`);
    expect(result.ok).toBe(true);
    expect(result.warnings).toEqual([expect.objectContaining({ severity: "warning", message: expect.stringContaining("bez filtra") })]);
  });

  it("checks webhooks in both directions and form inputs of actions", () => {
    const hooks = `${base}webhooks:\n  pogoda:\n    receive:\n      level: number\n  zlecenie:\n    request: POST https://api.example.pl/z\n    response:\n      numer: text\n`;
    expectError(`${hooks}rules:\n  - name: X\n    when: zlecenie.received\n    do:\n      - furtka.lock\n`, "zlecenie.received", /wychodzący/);
    expectError(`${hooks}rules:\n  - name: X\n    when: pogoda.received\n    do:\n      - pogoda.send\n`, "pogoda.send", /przychodzący/);
    expectError(`${hooks}rules:\n  - name: X\n    when: pogoda.received\n    if: pogoda.poziom > 1\n    do:\n      - zlecenie.send\n`, "pogoda.poziom", /nie ma właściwości „poziom”.*level/);
    expectError(`${base}actions:\n  z:\n    label: Z\n    who: admin\n    ask:\n      until: { type: date, label: Do }\n    do:\n      - hala.block: { from: now, until: input.do_kiedy, reason: X }\n`, "input.do_kiedy", /nie ma pola „do_kiedy”/);
  });

  it("parses a pasted curl command into a request", () => {
    expect(parseCurl(`curl -X POST https://a.pl/x \\\n  -H "Authorization: Bearer {{ secrets.t }}" \\\n  -d '{"a": 1}'`)).toEqual({
      method: "POST", url: "https://a.pl/x", headers: { Authorization: "Bearer {{ secrets.t }}" }, body: '{"a": 1}',
    });
    expect(parseCurl("curl --compressed https://a.pl")).toEqual({ error: expect.stringContaining("--compressed") });
  });

  it("extra field defaults are stored in the unit the CMS shows", () => {
    const src = `${base}extra_fields:
  limit:   { type: number, label: Limit, default: 2 }
  oplata:  { type: money, label: Opłata, default: 12.50zł }
  rabat:   { type: percent, label: Rabat, default: 20% }
  przerwa: { type: duration, label: Przerwa, default: 2h }
  pusty:   { type: number, label: Pusty }
`;
    const result = compileDsl(src);
    expect(result.ok && Object.fromEntries(Object.entries(result.model.fields).map(([k, f]) => [k, f.default])))
      .toEqual({ limit: 2, oplata: 12.5, rabat: 20, przerwa: 120, pusty: 0 });
    expectError(`${base}extra_fields:\n  oplata: { type: money, label: Opłata, default: dwadzieścia }\n`, "dwadzieścia", /kwota/);
  });
});
