import { expect, it } from "vitest";
import { renderMail, type MailKind } from "./templates";

it.each<MailKind>(["ticket", "expired", "conflicted", "cancelled", "refunded", "reminder"])("renders %s in Polish with Warsaw dates, amount and manage link", (kind) => {
  const rendered = renderMail(kind, { email: "customer@example.org", shortCode: "ABC123", facilityName: "Orlik Husarska", address: "ul. Husarska, Lublin",
    occurrences: [{ start: "2026-12-15T18:00:00Z", end: "2026-12-15T19:00:00Z" }], amount: 12050 }, "http://localhost:3000/r/customer-key");
  expect(rendered.subject).toContain("ABC123");
  expect(rendered.body).toContain("wt 15 gru, 19:00–20:00");
  expect(rendered.body).toContain("120,50");
  expect(rendered.body).toContain("http://localhost:3000/r/customer-key");
  expect(rendered.body).not.toContain("PIN:");
  expect(rendered.html).toContain("MOSiR Lublin");
  expect(rendered.html).toContain("wt 15 gru, 19:00–20:00");
  expect(rendered.html).toContain("120,50");
  expect(rendered.html).toContain('href="http://localhost:3000/r/customer-key"');
  expect(rendered.html).not.toContain("PIN do wejścia");
});

it("renders the PIN, validity and entry path while escaping contact data and URL attributes", () => {
  const start = "2026-12-15T18:00:00Z";
  const end = "2026-12-15T19:00:00Z";
  const rendered = renderMail("ticket", { email: "customer@example.org", shortCode: "ABC123",
    facilityName: "<Orlik>", address: "Husarska & okolice", occurrences: [{ start, end }], amount: 0 },
  'https://app.test/r/key?a=1&b="2"', { pin: "001234", windows: [{ from: start, to: end }], entryPath: ["Brama <A>", "Szatnia"] });

  expect(rendered.body).toContain("PIN: 001234");
  expect(rendered.html).toContain("PIN do wejścia");
  expect(rendered.html).toContain("001234</div>");
  expect(rendered.html).toContain("Kod działa wyłącznie w podanych oknach");
  expect(rendered.html).toContain("<li>Brama &lt;A&gt;</li><li>Szatnia</li>");
  expect(rendered.html).toContain("&lt;Orlik&gt;");
  expect(rendered.html).toContain("Husarska &amp; okolice");
  expect(rendered.html).toContain('href="https://app.test/r/key?a=1&amp;b=&quot;2&quot;"');
});

it("renders reservation_links once per series with Warsaw time and private links", async () => {
  const { renderReservationLinks } = await import("./templates");
  const rendered = renderReservationLinks([{ facilityName: "Sala Husarska", url: "https://example.test/r/private-token", occurrences: [
    { start: "2026-07-14T16:00:00Z", end: "2026-07-14T17:00:00Z" },
    { start: "2026-12-15T17:00:00Z", end: "2026-12-15T18:00:00Z" },
  ] }]);
  expect(rendered.subject).toBe("Twoje rezerwacje · Sport po dzwonku");
  expect(rendered.body).toContain("Sala Husarska");
  expect(rendered.body).toContain("wt 14 lip, 18:00–19:00");
  expect(rendered.body).toContain("wt 15 gru, 18:00–19:00");
  expect(rendered.body.match(/https:\/\/example.test\/r\/private-token/g)).toHaveLength(1);
  expect(rendered.body).toContain("Poprzednie linki");
  expect(rendered.body).not.toContain("PIN");
  expect(rendered.html).toContain("wt 14 lip, 18:00–19:00");
  expect(rendered.html).toContain("wt 15 gru, 18:00–19:00");
  expect(rendered.html.match(/href="https:\/\/example.test\/r\/private-token"/g)).toHaveLength(1);
});

it("staff templates describe one-time links and their different expiry in Polish", async () => {
  const { renderStaffMail } = await import("./templates");
  const url = "https://example.test/panel/haslo/private-token";
  const invite = renderStaffMail("staff_invite", url), reset = renderStaffMail("staff_password_reset", url);
  expect(invite.subject).toBe("Ustaw hasło do panelu Sport po dzwonku");
  expect(invite.body).toContain("72 godziny");
  expect(reset.body).toContain("1 godzinę");
  expect(reset.body).toContain("pomiń tę wiadomość");
  expect(invite.html).toContain("72 godziny");
  expect(reset.html).toContain("1 godzinę");
  expect(reset.html).toContain("pomiń tę wiadomość");
  for (const mail of [invite, reset]) {
    expect(mail.body).toContain(url);
    expect(mail.body).toContain("jednorazowy");
    expect(mail.body).toContain("co najmniej 12 znaków");
    expect(mail.html).toContain(`href="${url}"`);
  }
});
