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
});

it("staff templates describe one-time links and their different expiry in Polish", async () => {
  const { renderStaffMail } = await import("./templates");
  const url = "https://example.test/panel/haslo/private-token";
  const invite = renderStaffMail("staff_invite", url), reset = renderStaffMail("staff_password_reset", url);
  expect(invite.subject).toBe("Ustaw hasło do panelu Sport po dzwonku");
  expect(invite.body).toContain("72 godziny");
  expect(reset.body).toContain("1 godzinę");
  expect(reset.body).toContain("pomiń tę wiadomość");
  for (const mail of [invite, reset]) {
    expect(mail.body).toContain(url);
    expect(mail.body).toContain("jednorazowy");
    expect(mail.body).toContain("co najmniej 12 znaków");
  }
});
