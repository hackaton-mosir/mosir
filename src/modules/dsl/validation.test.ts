/**
 * Every validation rule of the facility DSL: an invalid plan must be rejected with a message
 * the director can act on, pointing at the line that causes it.
 */
import { describe, expect, it } from "vitest";
import { compileDsl } from "./compile";

const PLAN = `spaces:
  hala:
    slot: 60m
    devices: [furtka, swiatlo]
devices:
  furtka:  { type: lock, driver: sim, accepts: pin }
  swiatlo: { type: light, driver: sim }
  brama:   { type: lock, driver: sim }
extra_schedules:
  liga: { label: Mecze ligi }
extra_fields:
  limit: { type: number, label: Limit, default: 2 }
webhooks:
  wynik:
    receive: { ph: number }
  zglos:
    request: POST https://serwis.example.pl/zgloszenia
actions:
  sprzatanie:
    label: Sprzątanie
    do:
      - hala.block: { for: 1h, reason: Sprzątanie }
  obsluga:
    label: Obsługa
    who: staff
    do:
      - furtka.open
  wejscie:
    label: Wejdź
    who: customer
    do:
      - furtka.open
`;

const swap = (from: string, to: string) => {
  if (!PLAN.includes(from)) throw new Error(`fixture has no ${from}`);
  return PLAN.replace(from, to);
};
const add = (extra: string) => PLAN + extra;
/** The outgoing webhook's request line; cases append options right after it. */
const REQ = "    request: POST https://serwis.example.pl/zgloszenia\n";
/** One rule; `steps` are lines under `do:` without indentation. */
const rule = (when: string, steps: string[], extra = "") =>
  add(`rules:\n  - name: Test\n    when: ${when}\n${extra}    do:\n${steps.map((s) => `      ${s}\n`).join("")}`);
const ticket = (body: string) => add(`messages:\n  ticket:\n    subject: Bilet\n    body: "${body}"\n`);
const action = (body: string) => add(`  wlasna:\n${body}`);

type Case = [title: string, yaml: string, needle: string, message: RegExp];

function expectRejected(yaml: string, needle: string, message: RegExp) {
  const result = compileDsl(yaml);
  const errors = result.ok ? [] : result.errors;
  const found = errors.find((e) => message.test(e.message));
  expect(found, `errors: ${JSON.stringify(errors, null, 1)}`).toBeDefined();
  // Cases append to the fixture, so the offending line is the last one containing the needle.
  const line = yaml.split("\n").findLastIndex((l) => l.includes(needle)) + 1;
  expect(line, `needle ${needle}`).toBeGreaterThan(0);
  expect(found!.line, found!.message).toBe(line);
}

it("the fixture plan itself is valid", () => {
  const result = compileDsl(PLAN);
  expect(result.ok ? [] : result.errors).toEqual([]);
});

describe.each<[string, Case[]]>([
  ["plan structure", [
    ["CMS data in the plan", add("facility:\n  name: Hala\n"), "facility:", /Nazwa, adres i opis obiektu są w CMS-ie/],
    ["settings in the plan", add("settings: {}\n"), "settings:", /Własne pola deklaruj w extra_fields/],
    ["unknown section", add("lighting: {}\n"), "lighting:", /Nieznana sekcja „lighting”/],
    ["no spaces at all", "payment: mock\n", "payment", /potrzebuje sekcji spaces/],
    ["section that is not a map of names", swap("extra_fields:\n  limit: { type: number, label: Limit, default: 2 }", "extra_fields: [limit]"), "extra_fields:", /Sekcja „extra_fields” musi być mapą nazw/],
    ["name with capitals", swap("  limit: { type", "  Limit: { type"), "Limit:", /małe litery, cyfry i _/],
    ["name taken by a built-in object", swap("  limit: { type", "  booking: { type"), "booking: { type", /zarezerwowana przez system/],
    ["name of a built-in schedule", swap("  liga: { label", "  lessons: { label"), "lessons:", /zarezerwowana przez system/],
    ["the same name in two sections", swap("  limit: { type", "  furtka: { type"), "furtka: { type: number", /już użyta w innej sekcji/],
    ["payment provider that does not exist", add("payment: blik\n"), "payment: blik", /Nieznany dostawca płatności/],
  ]],
  ["devices", [
    ["device written as a word", swap("  brama:   { type: lock, driver: sim }", "  brama: lock"), "brama: lock", /type: …, driver: …/],
    ["unknown device kind", swap("brama:   { type: lock,", "brama:   { type: robot,"), "type: robot", /Nieznany rodzaj urządzenia/],
    ["driver that is not installed", swap("brama:   { type: lock, driver: sim }", "brama:   { type: lock, driver: acme }"), "driver: acme", /Sterownik „acme” nie jest zainstalowany/],
    ["driver without that kind", swap("swiatlo: { type: light, driver: sim }", "swiatlo: { type: light, driver: ttlock }"), "driver: ttlock", /nie obsługuje rodzaju „light”/],
    ["accepts something other than pin/qr", swap("accepts: pin", "accepts: nfc"), "accepts: nfc", /accepts: pin albo qr/],
    ["a light that takes codes", swap("swiatlo: { type: light, driver: sim }", "swiatlo: { type: light, driver: sim, accepts: pin }"), "swiatlo:", /tylko zamki i kołowroty/],
    ["driver that cannot read QR", swap("furtka:  { type: lock, driver: sim, accepts: pin }", "furtka:  { type: lock, driver: ttlock, accepts: qr }"), "furtka:  {", /nie przyjmuje kodów qr/],
    ["only: dark on a lock", swap("brama:   { type: lock, driver: sim }", "brama:   { type: lock, driver: sim, only: dark }"), "only: dark", /działa tylko dla światła/],
    ["device without a driver", swap("brama:   { type: lock, driver: sim }", "brama:   { type: lock }"), "brama:   { type: lock }", /Urządzenie potrzebuje driver/],
    ["unknown device option",swap("brama:   { type: lock, driver: sim }", "brama:   { type: lock, driver: sim, ip: 10.0.0.1 }"), "ip: 10.0.0.1", /Nieznana opcja „ip”/],
  ]],
  ["extra schedules and fields", [
    ["schedule without label", swap("liga: { label: Mecze ligi }", "liga: {}"), "liga: {}", /label: Opis dla dyrektora/],
    ["schedule owned by someone else", swap("liga: { label: Mecze ligi }", "liga: { label: Liga, owner: rodzice }"), "owner: rodzice", /owner: school \(dyrektor\) albo operator/],
    ["field written as a value", swap("limit: { type: number, label: Limit, default: 2 }", "limit: 2"), "limit: 2", /Pole: \{ type: number/],
    ["field of an unsupported type", swap("type: number, label: Limit", "type: text, label: Limit"), "type: text", /Typ pola: number, money, percent, duration/],
    ["field without label", swap("limit: { type: number, label: Limit, default: 2 }", "limit: { type: number }"), "limit: { type: number }", /potrzebuje label/],
    ["field owned by someone else", swap("label: Limit, default: 2", "label: Limit, owner: klub"), "owner: klub", /owner: school albo operator/],
    ["money default that is not an amount", swap("limit: { type: number, label: Limit, default: 2 }", "limit: { type: money, label: Opłata, default: dużo }"), "dużo", /kwota, np. 20zł/],
    ["number default that is text", swap("default: 2 }", "default: dwa }"), "default: dwa", /default: liczba/],
  ]],
  ["spaces", [
    ["second space", swap("    devices: [furtka, swiatlo]\n", "    devices: [furtka, swiatlo]\n  boisko: { slot: 60m }\n"), "boisko:", /Na razie obiekt ma jedną przestrzeń/],
    ["space written as a value", "spaces:\n  hala: 60m\n", "hala: 60m", /Przestrzeń: \{ slot/],
    ["label that is not text", swap("    slot: 60m\n", "    slot: 60m\n    label: [a, b]\n"), "label: [a, b]", /label: napis widoczny w portalu/],
    ["devices as a word", swap("devices: [furtka, swiatlo]", "devices: furtka"), "devices: furtka", /devices: lista nazw urządzeń/],
    ["device that is a schedule", swap("devices: [furtka, swiatlo]", "devices: [furtka, liga]"), "devices: [furtka, liga]", /„liga” nie jest urządzeniem/],
    ["device listed twice", swap("devices: [furtka, swiatlo]", "devices: [furtka, furtka]"), "devices: [furtka, furtka]", /należy już do przestrzeni „hala”/],
    ["closed_during as a word", swap("    slot: 60m\n", "    slot: 60m\n    closed_during: liga\n"), "closed_during: liga", /closed_during: lista nazw grafików/],
    ["closed_during with a built-in schedule", swap("    slot: 60m\n", "    slot: 60m\n    closed_during: [opening_hours]\n"), "closed_during: [opening_hours]", /„opening_hours” jest grafikiem wbudowanym/],
    ["open_during with a non-schedule",swap("    slot: 60m\n", "    slot: 60m\n    open_during: [limit]\n"), "open_during: [limit]", /„limit” nie jest grafikiem/],
    ["season in a made-up format", swap("    slot: 60m\n", "    slot: 60m\n    season: summer\n"), "season: summer", /season: np. 1 apr - 31 oct/],
    ["slot not on the 15-minute grid", swap("slot: 60m", "slot: 50m"), "slot: 50m", /wielokrotność 15 minut/],
    ["slot longer than a day shift", swap("slot: 60m", "slot: 9h"), "slot: 9h", /od 15m do 8h/],
    ["parts out of range", swap("    slot: 60m\n", "    slot: 60m\n    parts: 0\n"), "parts: 0", /parts: liczba od 1 do 20/],
    ["recurring as a word", swap("    slot: 60m\n", "    slot: 60m\n    recurring: tak\n"), "recurring: tak", /recurring: true albo false/],
    ["only_parts with zero", swap("    slot: 60m\n", "    slot: 60m\n    only_parts: [0]\n"), "only_parts: [0]", /only_parts: lista numerów części/],
    ["space payment that does not exist", swap("    slot: 60m\n", "    slot: 60m\n    payment: gotowka\n"), "payment: gotowka", /Płatność: mock/],
    ["sell as a list", swap("    slot: 60m\n", "    slot: 60m\n    sell: [residents]\n"), "sell: [residents]", /sell: mapa grup klientów/],
    ["unknown customer group", swap("    slot: 60m\n", "    slot: 60m\n    sell: { emeryci: {} }\n"), "emeryci", /Nieznana grupa klientów/],
    ["group options as a word", swap("    slot: 60m\n", "    slot: 60m\n    sell: { clubs: free }\n"), "clubs: free", /Opcje grupy: mapa/],
    ["season set per group", swap("    slot: 60m\n", "    slot: 60m\n    sell: { clubs: { season: 1 apr - 31 oct } }\n"), "season: 1 apr", /Nieznana opcja „season”/],
    ["ask as a list", swap("    slot: 60m\n", "    slot: 60m\n    ask: [druzyna]\n"), "ask: [druzyna]", /ask: mapa pole → \{ type, label \}/],
    ["ask field of an unknown type", swap("    slot: 60m\n", "    slot: 60m\n    ask: { druzyna: { type: photo } }\n"), "druzyna", /Pole formularza: \{ type: number\|text/],
  ]],
  ["webhooks", [
    ["webhook written as a URL", swap("    request: POST https://serwis.example.pl/zgloszenia\n", "") .replace("  zglos:\n", "  zglos: https://x.pl\n"), "zglos: https", /Webhook: receive/],
    ["receive as a list", swap("receive: { ph: number }", "receive: [ph]"), "receive: [ph]", /receive: mapa pole → typ/],
    ["received field of unknown type", swap("receive: { ph: number }", "receive: { ph: float }"), "ph: float", /Typ pola: text, number/],
    ["request and curl together", swap("    request: POST https://serwis.example.pl/zgloszenia\n", "    request: POST https://serwis.example.pl/zgloszenia\n    curl: curl https://serwis.example.pl\n"), "    request: POST", /Użyj albo request, albo curl/],
    ["curl with a malformed header", swap("    request: POST https://serwis.example.pl/zgloszenia\n", "    curl: curl -H Bearer https://serwis.example.pl\n"), "curl: curl -H", /nagłówek „Bearer” ma postać Nazwa: wartość/],
    ["request without a method", swap("request: POST https://", "request: https://"), "request: https://", /request: METODA adres/],
    ["headers as a list", swap("    request: POST https://serwis.example.pl/zgloszenia\n", "    request: POST https://serwis.example.pl/zgloszenia\n    headers: [a]\n"), "headers: [a]", /headers: mapa nagłówek/],
    ["outgoing webhook without a target", swap("    request: POST https://serwis.example.pl/zgloszenia\n", "    timeout: 5s\n"), "zglos:", /potrzebuje request albo curl/],
    ["response as a list", swap("    request: POST https://serwis.example.pl/zgloszenia\n", "    request: POST https://serwis.example.pl/zgloszenia\n    response: [id]\n"), "response: [id]", /response: mapa pole → typ/],
    ["response field of unknown type", swap("    request: POST https://serwis.example.pl/zgloszenia\n", "    request: POST https://serwis.example.pl/zgloszenia\n    response: { id: uuid }\n"), "id: uuid", /Typ pola: text, number/],
    ["timeout over 30 seconds", swap("    request: POST https://serwis.example.pl/zgloszenia\n", "    request: POST https://serwis.example.pl/zgloszenia\n    timeout: 1m\n"), "timeout: 1m", /najwyżej 30s/],
    ["timeout that is not a duration", swap("    request: POST https://serwis.example.pl/zgloszenia\n", "    request: POST https://serwis.example.pl/zgloszenia\n    timeout: szybko\n"), "timeout: szybko", /timeout: np. 5s/],
    ["too many retries",swap("    request: POST https://serwis.example.pl/zgloszenia\n", "    request: POST https://serwis.example.pl/zgloszenia\n    retry: 9\n"), "retry: 9", /retry: liczba od 0 do 5/],
  ]],
  ["names in expressions", [
    ["unknown object with a property", rule("booking.ended", ["- furtka.open"], "    if: kasa.stan > 1\n"), "if: kasa", /Nieznana nazwa „kasa”/],
    ["booking in a schedule-based rule", rule("every day 06:00", ["- furtka.open"], "    if: booking.price > 1\n"), "if: booking", /harmonogram nie dotyczy jednej rezerwacji/],
    ["booking in a device event", rule("furtka.failed", ["- furtka.open"], "    if: booking.price > 1\n"), "if: booking", /dane są w event/],
    ["ticket before the booking has one", rule("booking.requested", ["- booking.reject: { reason: Nie }"], "    if: ticket.code == 1\n"), "if: ticket", /rezerwacja jeszcze nie ma biletu/],
    ["booking in an admin action", action("    label: X\n    do:\n      - if: booking.price > 1\n        do: [furtka.open]\n"), "if: booking", /akcja administratora nie ma rezerwacji/],
    ["booking in a webhook error handler", swap("    request: POST https://serwis.example.pl/zgloszenia\n", "    request: POST https://serwis.example.pl/zgloszenia\n    on_error:\n      - if: booking.price > 1\n        do: [furtka.open]\n"), "if: booking", /obsługa błędu webhooka/],
    ["form input in a message", add("messages:\n  ticket: \"{{ input.ile }}\"\n"), "input.ile", /„input” nie istnieje w tym miejscu \(wiadomość\)/],
    ["new price after the decision", rule("booking.confirmed", ["- furtka.open"], "    if: price > 0\n"), "if: price", /„price” nie istnieje w tym miejscu \(booking.confirmed\)/],
    ["secrets outside a webhook",rule("booking.ended", ["- admin.notify: { text: \"{{ secrets.token }}\" }"]), "secrets.token", /secrets\.\* można używać tylko w definicji webhooka/],
    ["method called like a property", rule("booking.ended", ["- furtka.open"], "    if: furtka.open(1)\n"), "if: furtka", /„open” nie jest metodą urządzenia/],
    ["device property that does not exist", rule("booking.ended", ["- furtka.open"], "    if: furtka.temp > 1\n"), "if: furtka", /Urządzenia „furtka” nie ma właściwości „temp” \(są: is_open\)/],
    ["space property that does not exist", rule("booking.ended", ["- furtka.open"], "    if: hala.size > 1\n"), "if: hala", /nie ma właściwości „size”/],
    ["schedule property that does not exist", rule("booking.ended", ["- furtka.open"], "    if: liga.size > 1\n"), "if: liga", /Grafiku „liga” nie ma właściwości „size”/],
    ["field used as an object", rule("booking.ended", ["- furtka.open"], "    if: limit.max > 1\n"), "if: limit", /Pole „limit” to wartość, nie obiekt/],
    ["action used as a value", rule("booking.ended", ["- furtka.open"], "    if: sprzatanie.done\n"), "if: sprzatanie", /Uruchomisz ją krokiem sprzatanie.run/],
    ["webhook field that was not declared", rule("wynik.received", ["- furtka.open"], "    if: wynik.chlor > 1\n"), "if: wynik", /Webhooka „wynik” nie ma właściwości „chlor” \(są: ph\)/],
    ["bookings without a filter", rule("every day 06:00", ["- furtka.open"], "    if: bookings.count > 1\n"), "if: bookings", /bookings.where\(space = …, date = …\)/],
    ["bookings filtered by an unknown key", rule("every day 06:00", ["- furtka.open"], "    if: bookings.where(color = red).count > 1\n"), "if: bookings", /Filtr: space, part/],
    ["unknown result of a filter", rule("every day 06:00", ["- furtka.open"], "    if: bookings.where(space = hala).total > 1\n"), "if: bookings", /Na wyniku filtra: count, any, first/],
    ["customer property that does not exist", rule("booking.ended", ["- furtka.open"], "    if: customer.age > 18\n"), "if: customer", /Obiektu „customer” nie ma właściwości „age”/],
    ["form field that the action does not ask", action("    label: X\n    ask: { ile: { type: number, label: Ile } }\n    do:\n      - if: input.czas > 1\n        do: [furtka.open]\n"), "if: input", /Akcja nie ma pola „czas” w ask/],
    ["empty condition", rule("booking.ended", ["- furtka.open"], "    if: \"\"\n"), "if: \"\"", /Brakuje wyrażenia/],
    ["condition that does not parse", rule("booking.ended", ["- furtka.open"], "    if: limit >\n"), "if: limit", /Wyrażenie: /],
  ]],
  ["texts and embeds", [
    ["missing text", rule("booking.ended", ["- admin.notify: { text: ~ }"]), "admin.notify", /Brakuje tekstu/],
    ["unclosed placeholder", ticket("{{ booking.start"), "body:", /Szablon: Niezamknięte \{\{/],
    ["unknown filter", ticket("{{ booking.start | weekday }}"), "body:", /Nieznany filtr „weekday”/],
    ["unknown filter in a rule text", rule("booking.ended", ["- admin.notify: { text: \"{{ booking.start | shout }}\" }"]), "admin.notify", /Nieznany filtr „shout”/],
    ["unknown embed", ticket("{{ @gif }}"), "body:", /Nieznana wstawka @gif/],
    ["button without a label", ticket("{{ @button(furtka.open) }}"), "body:", /@button przyjmuje 2 argument\(y\): text, target/],
    ["link in the subject line", add("messages:\n  ticket:\n    subject: \"{{ @link(furtka.open) }}\"\n    body: Bilet\n"), "subject:", /Linki do metod działają tylko w wiadomościach dla klienta/],
    ["link to a value", ticket("{{ @link(limit) }}"), "body:", /Oczekiwano metody do wykonania/],
    ["link to a text", ticket("{{ @link('furtka.open') }}"), "body:", /Oczekiwano metody do wykonania/],
    ["link to a device method that does not exist", ticket("{{ @link(furtka.explode) }}"), "body:", /Oczekiwano metody do wykonania/],
    ["link to a booking method that does not exist", ticket("{{ @link(booking.pay) }}"), "body:", /Oczekiwano metody do wykonania/],
    ["arguments for an embed without any", ticket("{{ @map(boisko) }}"), "body:", /@map przyjmuje 0 argument\(y\): brak/],
    ["unclosed statement", ticket("{% if limit > 1 %}Limit"), "body:", /Brakuje \{% endif %\}/],
    ["unclosed statement tag", ticket("{% if limit > 1"), "body:", /Niezamknięte \{%/],
    ["else without if", ticket("A{% else %}B"), "body:", /„else” bez wcześniejszego „if”/],
    ["loop in a template", ticket("{% for b in bookings %}x{% endfor %}"), "body:", /pętli nie ma/],
    ["embed without a name", ticket("{{ @ }}"), "body:", /Wstawka ma postać @nazwa/],
    ["filter that is not a name", ticket("{{ booking.start | 12 }}"), "body:", /Filtr ma postać nazwa/],
    ["filter arguments that do not parse", ticket("{{ booking.note | default(,) }}"), "body:", /Szablon: /],
    ["link to an admin action", ticket("{{ @link(sprzatanie) }}"), "body:", /Akcja „sprzatanie” jest dla administratora/],
    ["link to a staff action", ticket("{{ @link(obsluga) }}"), "body:", /Akcja „obsluga” jest dla obsługi/],
    ["link that locks a door", ticket("{{ @link(furtka.lock) }}"), "body:", /Metody „furtka.lock” nie można dać klientowi/],
    ["link to a device outside the space", ticket("{{ @link(brama.open) }}"), "body:", /„brama” nie należy do żadnej przestrzeni, więc link nie zadziała/],
    ["link that approves a booking", ticket("{{ @link(booking.approve) }}"), "body:", /Metody „booking.approve” nie można dać klientowi/],
    ["link with an unknown argument", ticket("{{ @link(booking.extend(hours = 1)) }}"), "body:", /booking.extend nie ma argumentu „hours”/],
    ["link with a positional argument", ticket("{{ @link(booking.extend(30m)) }}"), "body:", /booking.extend nie ma argumentu „\?”/],
    ["link cancelling many bookings", ticket("{{ @link(bookings.where(space = hala).cancel) }}"), "body:", /Operacji na wielu rezerwacjach nie można dać klientowi/],
    ["link argument with an unknown name", ticket("{{ @link(booking.extend(by = customer.age)) }}"), "body:", /„customer” nie ma właściwości „age”/],
    ["text embed with an unknown property", ticket("{{ @button(customer.age, furtka.open) }}"), "body:", /„customer” nie ma właściwości „age”/],
    ["QR with an unknown property", ticket("{{ @qr(ticket.pin) }}"), "body:", /„ticket” nie ma właściwości „pin”/],
    ["embed arguments closed twice", ticket("{{ @qr(a) + (b) }}"), "body:", /zamknij nawias tylko raz/],
    ["message that is a list", add("messages:\n  ticket: [a]\n"), "ticket: [a]", /Wiadomość: tekst albo \{ subject/],
    ["message with a bad name", add("messages:\n  Bilet: Cześć\n"), "Bilet:", /Nazwa wiadomości: małe litery/],
    ["messages as a list", add("messages: [ticket]\n"), "messages:", /messages: mapa nazwa → treść/],
  ]],
  ["webhook requests and secrets", [
    ["unknown name in a header", swap(REQ, `${REQ}    headers: { X-Obiekt: "{{ obiektt.name }}" }\n`), "X-Obiekt", /Nieznana nazwa „obiektt”/],
    ["unknown booking property in the body", swap(REQ, `${REQ}    body: { od: "{{ booking.koniec }}" }\n`), "od:", /nie ma właściwości „koniec”/],
    ["unknown name deep in a body list", swap(REQ, `${REQ}    body:\n      pozycje:\n        - { nazwa: "{{ kasa.x }}" }\n`), "nazwa:", /Nieznana nazwa „kasa”/],
    ["unknown name in the address", swap("request: POST https://serwis.example.pl/zgloszenia", "request: POST https://serwis.example.pl/{{ obiekt.id }}"), "request: POST", /Nieznana nazwa „obiekt”/],
    ["unknown filter in a curl body", swap(REQ, "    curl: |\n      curl https://serwis.example.pl -d '{\"a\": \"{{ facility.name | shout }}\"}'\n"), "curl https", /Nieznany filtr „shout”/],
    ["form input in a webhook", swap(REQ, `${REQ}    body: { ile: "{{ input.ile }}" }\n`), "ile:", /„input” nie istnieje w tym miejscu \(treść webhooka\)/],
    ["embed in a webhook", swap(REQ, `${REQ}    body: { kod: "{{ @qr(ticket.code) }}" }\n`), "kod:", /Wstawki \(@qr\) działają tylko w wiadomościach/],
    ["template that does not close", swap(REQ, `${REQ}    headers: { Authorization: "Bearer {{ secrets.token" }\n`), "Authorization", /Szablon: Niezamknięte \{\{/],
    ["secrets without a name", swap(REQ, `${REQ}    headers: { Authorization: "Bearer {{ secrets }}" }\n`), "Authorization", /Podaj nazwę sekretu/],
    ["secret with a property", swap(REQ, `${REQ}    headers: { Authorization: "Bearer {{ secrets.token.value }}" }\n`), "Authorization", /Sekret to jedna wartość/],
    ["secret with a capital letter", swap(REQ, `${REQ}    headers: { Authorization: "Bearer {{ secrets.Token }}" }\n`), "Authorization", /Nazwa sekretu „Token”: małe litery/],
    ["secret sent over http", swap(REQ, `    request: POST http://serwis.example.pl/zgloszenia\n    headers: { Authorization: "Bearer {{ secrets.token }}" }\n`), "request: POST http:", /musi iść przez https/],
    ["header name with a space", swap(REQ, `${REQ}    headers: { "X Api": a }\n`), "X Api", /Nagłówek „X Api”: litery, cyfry i -/],
    ["header name with a space in curl", swap(REQ, "    curl: |\n      curl -H 'X Api: a' https://serwis.example.pl\n"), "curl: |", /Nagłówek „X Api”/],
    ["booking webhook sent from a schedule", swap(REQ, `${REQ}    body: { od: "{{ booking.end }}" }\n`) + "rules:\n  - name: Test\n    when: every day 06:00\n    do:\n      - zglos.send\n", "- zglos.send", /Webhook „zglos” używa booking\.\*, a tu tego nie ma \(harmonogram/],
    ["ticket webhook sent from an admin action", swap(REQ, `${REQ}    body: { kod: "{{ ticket.code }}", klient: "{{ customer.name }}" }\n`) + "  wyslij:\n    label: Wyślij\n    do: [zglos.send]\n", "do: [zglos.send]", /używa customer\.\*, ticket\.\*/],
  ]],
  ["steps", [
    ["steps as a single word", add("rules:\n  - name: Test\n    when: booking.ended\n    do: furtka.open\n"), "do: furtka", /Reguła potrzebuje kroków w do/],
    ["action steps as a word", action("    label: X\n    do: furtka.open\n"), "do: furtka", /do: lista kroków/],
    ["a number as a step", rule("booking.ended", ["- 5"]), "- 5", /Krok: metoda \(np. furtka.open\)/],
    ["if without do", rule("booking.ended", ["- if: limit > 1"]), "- if: limit", /Po if potrzebne jest do/],
    ["if step with a broken condition", rule("booking.ended", ["- if: limit >", "  do: [furtka.open]"]), "- if: limit", /Wyrażenie: /],
    ["note set where there is no booking", rule("every day 06:00", ["- set: { booking.note: Sprawdzone }"]), "booking.note", /Notatka rezerwacji można zmienić tylko w: booking\.\*/],
    ["choose branch with a broken condition", rule("booking.ended", ["- choose:", "    - if: limit >", "      do: [furtka.open]"]), "- if: limit", /Wyrażenie: /],
    ["waiting until a broken condition", rule("booking.ended", ["- wait: { until: \"limit >\" }"]), "wait:", /Wyrażenie: /],
    ["waiting without a duration", rule("booking.ended", ["- wait:"]), "- wait:", /wait: np. 5m/],
    ["argument that does not parse", rule("booking.ended", ["- swiatlo.on: { level: \"50 +\" }"]), "swiatlo.on", /Wyrażenie: /],
    ["two methods in one step", rule("booking.ended", ["- { furtka.open: {}, swiatlo.off: {} }"]), "furtka.open: {}", /Krok ma jedną nazwę/],
    ["set with a value", rule("booking.pricing", ["- set: 5"]), "set: 5", /set: \{ price: price \* 1.2 \}/],
    ["set of something not settable", rule("booking.pricing", ["- set: { booking.start: now }"]), "booking.start: now", /set zmienia tylko: price/],
    ["price set outside pricing", rule("booking.confirmed", ["- set: { price: 0 }"]), "price: 0", /Cena można zmienić tylko w: booking.pricing/],
    ["choose with one branch as a map", rule("booking.ended", ["- choose: { if: limit > 1 }"]), "choose:", /choose: lista gałęzi/],
    ["else before the last branch", rule("booking.ended", ["- choose:", "    - else: [furtka.open]", "    - if: limit > 1", "      do: [furtka.open]"]), "- else:", /else musi być ostatnią gałęzią/],
    ["branch without do", rule("booking.ended", ["- choose:", "    - if: limit > 1"]), "- if: limit", /Gałąź: \{ if: warunek, do: \[kroki\] \}/],
    ["waiting inside a decision", rule("booking.requested", ["- wait: 5m"]), "wait: 5m", /W decyzji \(booking.requested, booking.pricing\) nie można czekać/],
    ["waiting for longer than a month", rule("booking.ended", ["- wait: 40d"]), "wait: 40d", /najwyżej 30 dni/],
    ["do without if", rule("booking.ended", ["- do: [furtka.open]"]), "- do:", /„do” bez if/],
    ["step that does not parse", rule("booking.ended", ["- furtka."]), "- furtka.", /Krok: /],
    ["step that is a value", rule("booking.ended", ["- limit"]), "- limit", /Krok to obiekt.metoda/],
    ["schedule used as an object with methods", rule("booking.ended", ["- liga.stop"]), "- liga.stop", /„liga” nie ma metod/],
    ["unknown object in a step", rule("booking.ended", ["- kasa.open"]), "- kasa.open", /Nieznana nazwa „kasa”/],
    ["booking in a scheduled step", rule("every day 06:00", ["- booking.cancel"]), "- booking.cancel", /„booking” nie istnieje w tym miejscu/],
    ["sending an incoming webhook", rule("booking.ended", ["- wynik.send"]), "- wynik.send", /Webhook „wynik” jest przychodzący/],
    ["method that does not exist", rule("booking.ended", ["- furtka.explode"]), "- furtka.explode", /Brak metody „explode”. Dostępne: open, lock, hold_open/],
    ["built-in object without methods", rule("booking.ended", ["- facility.close"]), "- facility.close", /Brak metody „close”. Dostępne: brak/],
    ["opening a door inside a decision", rule("booking.requested", ["- furtka.open"]), "- furtka.open", /W decyzji \(booking.requested\) wolno tylko sprawdzać/],
    ["rejecting after confirmation", rule("booking.confirmed", ["- booking.reject: { reason: Nie }"]), "booking.reject", /działa tylko w regule when: booking.requested/],
    ["customer action touching other bookings", action("    label: X\n    who: customer\n    do:\n      - bookings.where(space = hala).cancel\n"), "bookings.where", /Akcja klienta nie może zmieniać innych rezerwacji/],
    ["customer action locking a door", action("    label: X\n    who: customer\n    do:\n      - furtka.lock\n"), "- furtka.lock", /Akcja klienta nie może wywołać „furtka.lock”/],
    ["customer action opening a device outside the space", action("    label: X\n    who: customer\n    do:\n      - brama.open\n"), "- brama.open", /„brama” nie należy do żadnej przestrzeni/],
    ["customer action run without a booking", rule("every day 06:00", ["- wejscie.run"]), "- wejscie.run", /działa w kontekście rezerwacji klienta/],
    ["arguments as a value", rule("booking.ended", ["- hala.block: 5"]), "hala.block: 5", /Argumenty metody: mapa/],
    ["unknown argument", rule("booking.ended", ["- hala.block: { reason: X, powod: Y }"]), "hala.block", /Metoda „block” nie ma argumentu „powod” \(są: for, from, until, reason\)/],
    ["argument for a method without any", rule("booking.ended", ["- furtka.open: { for: 5m }"]), "furtka.open", /Metoda „open” nie ma argumentu „for”\.$/],
    ["message that is not defined", rule("booking.ended", ["- customer.notify: { message: podziekowanie }"]), "customer.notify", /Nie ma wiadomości „podziekowanie” w messages/],
    ["required argument missing", rule("booking.ended", ["- hala.block: { for: 1h }"]), "hala.block", /Metoda „block” potrzebuje argumentu „reason”/],
    ["notify without content", rule("booking.ended", ["- customer.notify"]), "customer.notify", /customer.notify potrzebuje message albo text/],
  ]],
  ["actions", [
    ["action written as a word", action("    furtka.open\n"), "    furtka.open", /Akcja: \{ label: …, who/],
    ["action for an unknown audience", action("    label: X\n    who: everyone\n    do: [furtka.open]\n"), "who: everyone", /who: customer \(link w wiadomości\), admin albo staff/],
    ["action without label", action("    do: [furtka.open]\n"), "  wlasna:", /Akcja potrzebuje label/],
    ["customer action with a form", action("    label: X\n    who: customer\n    ask: { ile: { type: number } }\n    do: [furtka.open]\n"), "ask:", /Akcje klienta nie mają formularza/],
    ["action without steps", action("    label: X\n"), "  wlasna:", /Akcja potrzebuje kroków w do/],
  ]],
  ["rules", [
    ["rules as a map", add("rules:\n  sprzatanie: {}\n"), "sprzatanie: {}", /rules: lista reguł/],
    ["rule as a sentence", add("rules:\n  - Otwórz furtkę\n"), "- Otwórz", /Reguła: \{ name, when, if\?, do \}/],
    ["rule without a name", add("rules:\n  - when: booking.ended\n    do: [furtka.open]\n"), "- when:", /Reguła potrzebuje name/],
    ["rule without steps", add("rules:\n  - name: Test\n    when: booking.ended\n"), "- name: Test", /Reguła potrzebuje kroków w do/],
    ["rule without when",add("rules:\n  - name: Test\n    do: [furtka.open]\n"), "- name: Test", /Reguła potrzebuje when/],
    ["schedule on an unknown day", rule("every funday 06:00", ["- furtka.open"]), "every funday", /every: np. every day 06:30/],
    ["schedule at an impossible hour", rule("every day 25:00", ["- furtka.open"]), "every day 25", /every: np. every day 06:30/],
    ["relative time that does not parse", rule("2x before booking", ["- furtka.open"]), "2x before", /Czas względem rezerwacji/],
    ["trigger in prose", rule("gdy ktoś wejdzie", ["- furtka.open"]), "gdy ktoś", /when: obiekt.zdarzenie/],
    ["booking event that does not exist", rule("booking.paid", ["- furtka.open"]), "booking.paid", /„booking” nie ma zdarzenia „paid” \(są: requested/],
    ["device event of another kind", rule("furtka.rang", ["- furtka.open"]), "furtka.rang", /„furtka” nie ma zdarzenia „rang” \(są: opened, failed\)/],
    ["schedule event that does not exist", rule("liga.paused", ["- furtka.open"]), "liga.paused", /„liga” nie ma zdarzenia „paused” \(są: started, ended\)/],
    ["outgoing webhook as a trigger", rule("zglos.received", ["- furtka.open"]), "zglos.received", /Webhook „zglos” jest wychodzący/],
    ["incoming webhook event that does not exist", rule("wynik.sent", ["- furtka.open"]), "wynik.sent", /„wynik” nie ma zdarzenia „sent” \(są: received\)/],
    ["field as a trigger", rule("limit.changed", ["- furtka.open"]), "limit.changed", /„limit” nie ma zdarzeń/],
    ["unknown object as a trigger", rule("kasa.opened", ["- furtka.open"]), "kasa.opened", /Nieznana nazwa „kasa”/],
  ]],
])("rejects invalid %s", (_, cases) => {
  it.each(cases)("%s", (_title, yaml, needle, message) => expectRejected(yaml, needle, message));
});

describe("positions", () => {
  it("YAML syntax errors point at the broken line, not the top of the file", () => {
    const yaml = "spaces:\n  hala: { slot: 60m }\ndevices:\n  furtka: { type: lock, driver: sim }\n  furtka: { type: lock, driver: sim }\n";
    const result = compileDsl(yaml);
    expect(result.ok ? null : result.errors[0]).toMatchObject({ line: 5, column: 3, message: expect.stringMatching(/^Błąd składni YAML: Map keys must be unique/) });
  });

  it("a plan that is not a map is rejected at its first line, an empty one too", () => {
    for (const yaml of ["- spaces\n", "", "   \n"]) {
      expect(compileDsl(yaml)).toMatchObject({ ok: false, errors: [{ line: 1, column: 1, message: expect.stringMatching(/mapą sekcji/) }] });
    }
  });

  it("errors inside a block text point at the line and column of the placeholder", () => {
    const yaml = add("messages:\n  ticket:\n    body: |\n      Cześć!\n      Wejście: {{ @link(furtka.lock) }}\n");
    const result = compileDsl(yaml);
    const line = yaml.split("\n").findIndex((l) => l.includes("Wejście")) + 1;
    // The message is about `lock`, so the editor underlines the method name.
    expect(result.ok ? null : result.errors[0]).toMatchObject({ line, column: "      Wejście: {{ @link(furtka.".length + 1 });
  });

  it("an error on the first line of a block text points into that line", () => {
    const yaml = add("messages:\n  ticket:\n    body: |\n      {{ booking.koniec }}\n      Do zobaczenia\n");
    const result = compileDsl(yaml);
    const line = yaml.split("\n").findIndex((l) => l.includes("booking.koniec")) + 1;
    expect(result.ok ? null : result.errors[0]).toMatchObject({ line, column: "      {{ booking.".length + 1 });
  });

  it("errors on a deeper-indented line of a block text keep that line's own indentation", () => {
    const yaml = add("messages:\n  ticket:\n    body: |\n      Lista:\n        - {{ booking.koniec }}\n");
    const result = compileDsl(yaml);
    const line = yaml.split("\n").findIndex((l) => l.includes("booking.koniec")) + 1;
    expect(result.ok ? null : result.errors[0]).toMatchObject({ line, column: "        - {{ booking.".length + 1 });
  });

  it("errors in a quoted value point inside the quotes", () => {
    const yaml = rule("booking.ended", ["- admin.notify: { text: \"Koniec {{ booking.koniec }}\" }"]);
    const result = compileDsl(yaml);
    const text = yaml.split("\n").find((l) => l.includes("admin.notify"))!;
    expect(result.ok ? null : result.errors[0].column).toBe(text.indexOf("booking.koniec") + "booking.".length + 1);
  });

  it("errors are sorted by position so the editor lists them top to bottom", () => {
    const yaml = add("rules:\n  - name: A\n    when: kasa.x\n    do: [furtka.open]\n  - name: B\n    when: booking.paid\n    do: [furtka.open]\nmessages:\n  ticket: \"{{ a | zz }} {{ b | yy }}\"\nlighting: {}\n");
    const result = compileDsl(yaml);
    const positions = result.ok ? [] : result.errors.map((e) => [e.line, e.column]);
    expect(positions).toEqual([...positions].sort(([la, ca], [lb, cb]) => la - lb || ca - cb));
    expect(positions).toHaveLength(5);
    // Two filters on one line: listed left to right.
    expect(result.ok ? [] : result.errors.filter((e) => e.message.startsWith("Nieznany filtr")).map((e) => e.message))
      .toEqual([expect.stringContaining("„zz”"), expect.stringContaining("„yy”")]);
  });
});

describe("webhook requests and secrets", () => {
  /** The fixture's spare device always warns; these tests are about the other warnings. */
  const warningsOf = (yaml: string, options?: Parameters<typeof compileDsl>[1]) => compileDsl(yaml, options).warnings.filter((w) => !w.message.includes("„brama”"));
  const withSecret = (headers: string, extra = "") => swap("    request: POST https://serwis.example.pl/zgloszenia\n",
    `    request: POST https://serwis.example.pl/zgloszenia\n    headers: ${headers}\n${extra}`);

  it("records the secrets and booking names a request reads", () => {
    const yaml = withSecret("{ Authorization: \"Bearer {{ secrets.token }}\", X-Klucz: \"{{ secrets.klucz | default('') }}\" }",
      "    body: { od: \"{{ booking.end }}\", kto: \"{% if customer.group == clubs %}{{ customer.name }}{% endif %}\", ile: 3 }\n");
    const result = compileDsl(yaml);
    expect(result.ok ? result.model.webhooks.zglos : result.errors).toMatchObject({ secrets: ["klucz", "token"], uses: ["booking", "customer"] });
  });

  it("an address may hold a placeholder with spaces", () => {
    const yaml = swap("request: POST https://serwis.example.pl/zgloszenia", "request: POST https://serwis.example.pl/{{ facility.name }}/zgloszenia");
    expect(compileDsl(yaml)).toMatchObject({ ok: true, model: { webhooks: { zglos: { url: "https://serwis.example.pl/{{ facility.name }}/zgloszenia" } } } });
  });

  it("a booking webhook can be sent from a booking rule", () => {
    const yaml = withSecret("{ X-Od: \"{{ booking.end }}\" }") + "rules:\n  - name: Test\n    when: booking.ended\n    do: [zglos.send]\n";
    expect(compileDsl(yaml).ok).toBe(true);
  });

  it("without the CMS list no secret is reported; with it, each missing one once, where it is first used", () => {
    const yaml = withSecret("{ Authorization: \"Bearer {{ secrets.token }}\", X-Kopia: \"{{ secrets.token }}\", X-Inny: \"{{ secrets.inny }}\" }");
    expect(warningsOf(yaml)).toEqual([]);
    expect(compileDsl(yaml, { secrets: ["inny"] }).ok).toBe(true);
    const line = yaml.split("\n").findIndex((l) => l.includes("secrets.token")) + 1;
    const text = yaml.split("\n")[line - 1];
    expect(warningsOf(yaml, { secrets: ["inny"] })).toEqual([{ line, column: text.indexOf("secrets.token") + "secrets.".length + 1, severity: "warning",
      message: "Sekret „token” nie jest ustawiony w CMS-ie (Plan obiektu → Integracje). Bez niego webhook się nie wyśle." }]);
    expect(warningsOf(yaml, { secrets: ["inny", "token"] })).toEqual([]);
  });

  it("a secret inside a pasted curl points at its place in the curl text", () => {
    const yaml = swap("    request: POST https://serwis.example.pl/zgloszenia\n",
      "    curl: |\n      curl https://serwis.example.pl \\\n        -H \"X-Api-Key: {{ secrets.klucz }}\"\n");
    const line = yaml.split("\n").findIndex((l) => l.includes("secrets.klucz")) + 1;
    expect(warningsOf(yaml, { secrets: [] }).map((w) => [w.line, w.column])).toEqual([[line, yaml.split("\n")[line - 1].indexOf("klucz") + 1]]);
  });

  it("warns about plain http and about a secret in the address", () => {
    const http = swap("request: POST https://", "request: POST http://");
    expect(warningsOf(http).map((w) => w.message)).toEqual([expect.stringMatching(/http:\/\/ wysyła dane bez szyfrowania/)]);
    const inUrl = swap("request: POST https://serwis.example.pl/zgloszenia", "request: POST https://serwis.example.pl/zgloszenia?key={{ secrets.klucz }}");
    expect(warningsOf(inUrl).map((w) => w.message)).toEqual([expect.stringMatching(/Sekret w adresie trafia do logów/)]);
  });
});
