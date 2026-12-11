import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatAmount } from "@/lib/format";
import { compileDsl, UNKNOWN, type Scope } from "@/src/modules/dsl";
import { isDslMailStep, renderDslMessage, renderPlanOverride, reservationScope, withCustomerFooter } from "./dsl";
import type { ReservationContact, Ticket } from "./providers";

const contact: ReservationContact = {
  email: "jan@example.org", shortCode: "ABC123", facilityName: "Orlik Kraśnicka", address: "al. Kraśnicka 1, Lublin",
  occurrences: [{ start: "2026-12-15T18:00:00.000Z", end: "2026-12-15T19:00:00.000Z" }], amount: 12050, recurring: false,
};
const ticket: Ticket = { pin: "482913", windows: [{ from: "2026-12-15T17:50:00.000Z", to: "2026-12-15T19:05:00.000Z" }], entryPath: [] };
const now = new Date("2026-12-15T10:00:00Z");
const scope = reservationScope(contact, ticket, now);

describe("renderDslMessage", () => {
  it("renders values with Warsaw dates, money in grosze and conditionals", async () => {
    const out = await renderDslMessage({
      subject: "Bilet: {{ facility.name }}, {{ booking.start | date }}",
      body: "{{ booking.start | time }}–{{ booking.end | time }}\nCena: {{ booking.price | money }}\n{% if booking.recurring %}seria{% else %}jednorazowo{% endif %}\n{{ customer.name | default(\"Cześć!\") }} {{ facility.name | upper }}",
    }, scope);
    expect(out.subject).toBe("Bilet: Orlik Kraśnicka, wt 15 gru");
    expect(out.body).toBe(`19:00–20:00\nCena: ${formatAmount(12050)}\njednorazowo\nCześć! ORLIK KRAŚNICKA`);
  });

  it("turns embeds into text and HTML; buttons fall back to the manage link", async () => {
    const out = await renderDslMessage({ body: "Kod: {{ @code(ticket.code) }}\n{{ @button(\"Otwórz bramę\", brama.open) }}\n{{ @divider }}\n{{ @map }}\n{{ @calendar }}\n{{ @photo(wejscie) }}" },
      scope, { manageUrl: "https://app.test/r/tok", address: contact.address, dates: contact.occurrences, facilityName: contact.facilityName });
    expect(out.body).toContain("Kod: 482913");
    expect(out.body).toContain("Otwórz bramę: https://app.test/r/tok");
    expect(out.body).toContain("https://www.google.com/maps/search/?api=1&query=al.%20Kra%C5%9Bnicka%201%2C%20Lublin");
    expect(out.body).toContain("dates=20261215T180000Z/20261215T190000Z");
    expect(out.body).not.toContain("\u0000");
    expect(out.html).toContain("Otwórz bramę");
    expect(out.html).toContain("482913</div>");
    expect(out.html).toContain("<hr");
  });

  it("uses the link resolver for method targets once action links exist", async () => {
    const out = await renderDslMessage({ body: "{{ @link(brama.open) }} {{ @qr(brama.open) }} {{ @qr(ticket.code) }}" }, scope,
      { link: () => "https://app.test/a/xyz", manageUrl: "https://app.test/r/tok" });
    expect(out.body).toBe("https://app.test/a/xyz https://app.test/a/xyz 482913");
  });

  it("escapes values and template text in HTML, never in plain text", async () => {
    const evil: Scope = { lookup: (name) => (name === "x" ? "<script>alert(1)</script>" : UNKNOWN) };
    const out = await renderDslMessage({ body: "<b>{{ x }}</b>" }, evil);
    expect(out.body).toBe("<b><script>alert(1)</script></b>");
    expect(out.html).toContain("&lt;b&gt;&lt;script&gt;alert(1)&lt;/script&gt;&lt;/b&gt;");
    expect(out.html).not.toContain("<script>");
  });

  it("leaves no stray spacing where a value is blank", async () => {
    const out = await renderDslMessage({ subject: "Odwołane: {{ facility.name }}, {{ booking.start | date }}", body: "Cześć {{ customer.name }}!\nTerminy: {{ @dates }}\nKoniec." },
      reservationScope({ ...contact, occurrences: [] }, null, now), { dates: contact.occurrences });
    expect(out.subject).toBe("Odwołane: Orlik Kraśnicka");
    expect(out.body).toBe("Cześć!\nTerminy:\nwt 15 gru, 19:00–20:00\nKoniec.");
  });

  it("lists series dates and drops embeds with no data", async () => {
    const dates = [...contact.occurrences, { start: "2026-12-22T18:00:00.000Z", end: "2026-12-22T19:00:00.000Z" }];
    const out = await renderDslMessage({ body: "Terminy: {{ @dates }}\n\n\n\n{{ @map }}{{ @button(\"X\", brama.open) }}" }, scope, { dates });
    expect(out.body).toBe("Terminy:\nwt 15 gru, 19:00–20:00\nwt 22 gru, 19:00–20:00\n\nX");
  });
});

describe("reservationScope", () => {
  it("lets the rule scope win and fills in reservation names", async () => {
    const base: Scope = { lookup: (name) => (name === "facility" ? { host: true, get: () => "z reguły" } : UNKNOWN) };
    const out = await renderDslMessage({ body: "{{ facility.name }} {{ ticket.code }} {{ ticket.valid_to | time }} {{ nieznane }}" }, reservationScope(contact, ticket, now, base));
    expect(out.body).toBe("z reguły 482913 20:05 nieznane");
  });
});

it("withCustomerFooter adds the manage link (erasure anchor) to text and HTML", async () => {
  const out = withCustomerFooter(await renderDslMessage({ body: "Hej" }, scope), "https://app.test/r/tok");
  expect(out.body).toBe("Hej\n\nZarządzaj rezerwacją: https://app.test/r/tok\nZachowaj ten link dla siebie — daje dostęp do Twojej rezerwacji.\n\nSport po dzwonku · MOSiR Lublin");
  expect(out.html).toContain('<a href="https://app.test/r/tok"');
  expect(out.html).toContain("Zarządzaj rezerwacją");
  expect(out.html).toContain("Zachowaj ten link dla siebie");
});

describe("renderPlanOverride", () => {
  const plan = compileDsl(readFileSync("plans/demo/orlik-krasnicka.yaml", "utf8"));
  if (!plan.ok) throw new Error(JSON.stringify(plan.errors));

  it("renders the demo plan's ticket message instead of the built-in one", async () => {
    const out = await renderPlanOverride(plan.model, "ticket", contact, ticket, "https://app.test/r/tok", now, "Twój bilet · ABC123");
    expect(out?.subject).toBe("Bilet: Orlik Kraśnicka, wt 15 gru");
    expect(out?.body).toContain("Kod do bramy i zaplecza: 482913");
    expect(out?.body).toContain("Otwórz bramę: https://app.test/r/tok");
    expect(out?.body).toContain("/r/tok\n");
    expect(out?.html).toContain("Sport po dzwonku");
    expect(out?.html).toContain("482913</div>");
  });

  it("keeps the built-in message when the plan has no override or the kind is not a DSL default", async () => {
    expect(await renderPlanOverride(plan.model, "reminder", contact, ticket, "u", now, "s")).toBeNull();
    expect(await renderPlanOverride(plan.model, "refunded", contact, ticket, "u", now, "s")).toBeNull();
    expect(await renderPlanOverride(undefined, "ticket", contact, ticket, "u", now, "s")).toBeNull();
  });
});

it("isDslMailStep recognises mail methods only", () => {
  expect(isDslMailStep({ target: "customer", method: "notify" })).toBe(true);
  expect(isDslMailStep({ target: "admin", method: "notify" })).toBe(true);
  expect(isDslMailStep({ target: "ticket", method: "resend" })).toBe(true);
  expect(isDslMailStep({ target: "dispatcher", method: "alert" })).toBe(false);
  expect(isDslMailStep({ target: "brama", method: "open" })).toBe(false);
});
