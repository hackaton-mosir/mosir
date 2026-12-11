/**
 * What a valid plan compiles into: the `DslModel` the bridge and the runtime read.
 * Rejections and their messages live in validation.test.ts.
 */
import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compileDsl, parseCurl } from "./compile";
import type { DslModel } from "./model";

const base = `spaces:
  hala:
    slot: 90m
    devices: [furtka, drzwi, swiatlo]
devices:
  furtka:  { type: lock, driver: ttlock }
  drzwi:   { type: lock, driver: nuki, accepts: pin }
  swiatlo: { type: light, driver: shelly }
`;

function compiled(src: string): DslModel {
  const result = compileDsl(src);
  if (!result.ok) throw new Error(JSON.stringify(result.errors, null, 1));
  return result.model;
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

  it("compiles a space with options, customer-group overrides and a booking form", () => {
    const model = compiled(`spaces:
  basen:
    label: Basen 25 m
    slot: 45m
    parts: 6
    places: 8
    max_slots: 3
    season: 1 sep - 30 jun
    open_during: [ratownicy]
    closed_during: [liga]
    ask:
      druzyna: { type: select, label: Drużyna, options: [A, B] }
    sell:
      residents:
      clubs: { recurring: true, approval: true, payment: invoice, only_parts: [1, 2], ask: { trener: { type: text, label: Trener } } }
extra_schedules:
  ratownicy: { label: Dyżury ratowników, owner: operator }
  liga: { label: Liga }
`);
    expect(model.spaces.basen).toEqual({
      label: "Basen 25 m", slotMinutes: 45, parts: 6, places: 8, maxSlots: 3, recurring: false, approval: false,
      season: { from: "09-01", to: "06-30" }, devices: [], openDuring: ["ratownicy"], closedDuring: ["liga"],
      ask: { druzyna: { type: "select", label: "Drużyna", options: ["A", "B"] }, trener: { type: "text", label: "Trener" } },
      sell: { residents: {}, clubs: { recurring: true, approval: true, payment: "invoice", onlyParts: [1, 2] } },
    });
    expect(model.schedules.ratownicy).toEqual({ label: "Dyżury ratowników", owner: "operator", builtin: false, settingKey: "grafik_ratownicy" });
    expect(model.schedules.school_events).toMatchObject({ builtin: true, settingKey: "blokady_szkoly" });
    expect(model.payment).toBe("mock");
  });

  it("compiles every kind of trigger and step into what the rule engine runs", () => {
    const model = compiled(`${base}extra_schedules:
  liga: { label: Liga }
webhooks:
  czujnik:
    receive: { ph: number }
messages:
  dziekujemy: "Dziękujemy!"
rules:
  - name: Cena dla klubów
    when: booking.pricing
    do:
      - choose:
          - if: customer.group == clubs
            do: [{ set: { price: price * 80% } }]
          - else:
              - set: { price: price }
  - name: Przypomnienie
    when: 2h before booking
    do:
      - customer.notify: { message: dziekujemy }
  - name: Światło po wejściu
    when: drzwi.opened
    do:
      - swiatlo.on: { level: 80 }
      - wait: { until: not swiatlo.is_on }
  - name: Koniec ligi
    when: liga.ended
    do:
      - furtka.lock
  - name: Złe pH
    when: czujnik.received
    if: event.ph > 8
    do:
      - bookings.where(space = hala, date = today).cancel: { refund: 100%, reason: "Woda: pH {{ event.ph }}" }
  - name: Notatka
    when: booking.confirmed
    do:
      - set: { booking.note: "'Potwierdzono ' + customer.name" }
      - wait: 15m
`);
    const [pricing, reminder, light, league, water, note] = model.rules;
    expect(pricing).toMatchObject({ trigger: { k: "event", object: "booking", event: "pricing" }, steps: [{
      k: "choose", branches: [{ cond: "customer.group == clubs", steps: [{ k: "set", values: { price: "price * 80%" } }] }],
      otherwise: [{ k: "set", values: { price: "price" } }],
    }] });
    expect(reminder).toMatchObject({ trigger: { k: "relative", ms: 7_200_000, dir: "before" }, steps: [{ k: "call", target: "customer", method: "notify", args: { message: "dziekujemy" } }] });
    expect(light).toMatchObject({ trigger: { k: "event", object: "drzwi", event: "opened" }, steps: [
      { k: "call", target: "swiatlo", method: "on", args: { level: "80" } }, { k: "wait", until: "not swiatlo.is_on" },
    ] });
    expect(league.trigger).toEqual({ k: "event", object: "liga", event: "ended" });
    expect(water).toMatchObject({ if: "event.ph > 8", steps: [{ target: "bookings.where(space = hala, date = today)", method: "cancel", args: { refund: "100%", reason: "Woda: pH {{ event.ph }}" } }] });
    expect(note.steps).toMatchObject([{ k: "set", values: { "booking.note": "'Potwierdzono ' + customer.name" } }, { k: "wait", ms: 900_000 }]);
    expect(model.rules.map((r) => r.line)).toEqual([...model.rules.map((r) => r.line)].sort((a, b) => a - b));
  });

  it("compiles webhooks: received fields, a pasted curl, response paths and error handling", () => {
    const model = compiled(`${base}webhooks:
  pogoda:
    receive:
      opad: number
      ostrzezenie: { type: text, optional: true }
  serwis:
    curl: |
      curl -X PUT https://serwis.example.pl/zgloszenia \\
        -H "Authorization: Bearer {{ secrets.serwis }}" \\
        -d '{"obiekt": "{{ facility.name }}"}'
    response:
      numer: { type: text, path: data.id }
      termin: datetime
    timeout: 5s
    retry: 0
    on_error:
      - admin.notify: { text: "Serwis nie odpowiada: {{ error }}" }
`);
    expect(model.webhooks.pogoda).toEqual({ dir: "in", fields: { opad: { type: "number", optional: false }, ostrzezenie: { type: "text", optional: true } } });
    expect(model.webhooks.serwis).toEqual({
      dir: "out", method: "PUT", url: "https://serwis.example.pl/zgloszenia",
      headers: { Authorization: "Bearer {{ secrets.serwis }}" }, body: '{"obiekt": "{{ facility.name }}"}',
      response: { numer: { type: "text", path: "data.id" }, termin: { type: "datetime" } }, timeoutMs: 5000, retry: 0,
      onError: [{ k: "call", target: "admin", method: "notify", args: { text: "Serwis nie odpowiada: {{ error }}" }, line: expect.any(Number) }],
      secrets: ["serwis"], uses: [],
    });
  });

  it("compiles actions for each audience, with the admin's form", () => {
    const model = compiled(`${base}actions:
  zamknij_na:
    label: Zamknij na czas
    ask:
      do_kiedy: { type: datetime, label: Do kiedy }
    do:
      - hala.block: { from: now, until: input.do_kiedy, reason: Awaria }
  wpusc:
    label: Wpuść
    who: staff
    do: [furtka.open]
  wejscie:
    label: Otwórz furtkę
    who: customer
    do: [furtka.open]
messages:
  ticket:
    subject: "Bilet {{ booking.start | date }}"
    body: "{{ @button(\\"Wejdź\\", wejscie) }} {{ @qr(furtka.open) }} {{ @button(\\"Przedłuż\\", booking.extend(by = 30m)) }}"
  pozegnanie: Do zobaczenia!
`);
    expect(model.actions.zamknij_na).toMatchObject({ who: "admin", ask: { do_kiedy: { type: "datetime", label: "Do kiedy" } } });
    expect(Object.values(model.actions).map((a) => a.who)).toEqual(["admin", "staff", "customer"]);
    expect(model.messages).toEqual({
      ticket: { subject: "Bilet {{ booking.start | date }}", body: expect.stringContaining("@button") },
      pozegnanie: { body: "Do zobaczenia!" },
    });
  });

  it("warns about bulk changes unless they are limited to a space and a time", () => {
    const warnings = (filter: string) => {
      const result = compileDsl(`${base}actions:\n  odwolaj:\n    label: Odwołaj\n    do:\n      - bookings.where(${filter}).cancel: { refund: 100% }\n`);
      expect(result.ok).toBe(true);
      return result.warnings.map((w) => w.message);
    };
    expect(warnings("group = clubs")).toEqual([expect.stringContaining("bez filtra space i date")]);
    expect(warnings("space = hala")).toHaveLength(1);
    for (const narrow of ["space = hala, date = today", "space = hala, from = now", "space = hala, week = 51"]) expect(warnings(narrow)).toEqual([]);
  });

  it("warns about a device that belongs to no space, since codes and links cannot reach it", () => {
    const result = compileDsl(`${base}  zaplecze: { type: lock, driver: sim }\n`);
    expect(result).toMatchObject({ ok: true, warnings: [{ line: 9, message: expect.stringContaining("„zaplecze” nie jest przypisane") }] });
  });

  it("reports a broken device or webhook at its definition, before anything that uses it", () => {
    const result = compileDsl(`${base}  kamera: { type: camera, driver: sim }
webhooks:
  hook: { receive: [x] }
rules:
  - name: X
    when: kamera.failed
    if: kamera.is_open and hook.x
    do:
      - kamera.open
messages:
  ticket: "{{ @link(kamera.open) }}"
`);
    const errors = result.ok ? [] : result.errors;
    expect(errors[0]).toMatchObject({ line: 9, message: expect.stringContaining("Nieznany rodzaj urządzenia") });
    expect(errors[1]).toMatchObject({ line: 11, message: expect.stringContaining("receive: mapa") });
  });

  it("extra field defaults are stored in the unit the CMS shows", () => {
    const model = compiled(`${base}extra_fields:
  limit:   { type: number, label: Limit, default: 2 }
  oplata:  { type: money, label: Opłata, default: 12.50zł }
  rabat:   { type: percent, label: Rabat, default: 20% }
  przerwa: { type: duration, label: Przerwa, default: 2h }
  okno:    { type: duration, label: Okno, default: 30 }
  pusty:   { type: number, label: Pusty, owner: operator }
`);
    expect(Object.fromEntries(Object.entries(model.fields).map(([k, f]) => [k, f.default])))
      .toEqual({ limit: 2, oplata: 12.5, rabat: 20, przerwa: 120, okno: 30, pusty: 0 });
    expect(model.fields.pusty.owner).toBe("operator");
  });
});

describe("pasted curl commands", () => {
  it("become a request: method, headers, body and URL", () => {
    expect(parseCurl(`curl -X POST https://a.pl/x \\\n  -H "Authorization: Bearer {{ secrets.t }}" \\\n  -d '{"a": 1}'`)).toEqual({
      method: "POST", url: "https://a.pl/x", headers: { Authorization: "Bearer {{ secrets.t }}" }, body: '{"a": 1}',
    });
    expect(parseCurl(`curl --request DELETE --header 'X-Id: 7' "https://a.pl/x/\\"7\\""`)).toEqual({ method: "DELETE", url: 'https://a.pl/x/"7"', headers: { "X-Id": "7" } });
  });

  it("default to GET, or POST when there is a body", () => {
    expect(parseCurl("curl https://a.pl")).toEqual({ method: "GET", url: "https://a.pl", headers: {} });
    expect(parseCurl("curl --data-raw x https://a.pl")).toMatchObject({ method: "POST", body: "x" });
  });

  it("explain what is not supported", () => {
    expect(parseCurl("wget https://a.pl")).toEqual({ error: expect.stringContaining("zaczynać się od słowa curl") });
    expect(parseCurl("curl --compressed https://a.pl")).toEqual({ error: expect.stringContaining("--compressed") });
    expect(parseCurl("curl -X POST")).toEqual({ error: expect.stringContaining("brakuje adresu") });
    expect(parseCurl("curl https://a.pl -H")).toEqual({ error: expect.stringContaining("nagłówek „”") });
    expect(parseCurl("curl https://a.pl -X")).toEqual({ method: "GET", url: "https://a.pl", headers: {} });
    expect(parseCurl("curl https://a.pl -d")).toMatchObject({ method: "POST", body: "" });
  });
});
