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
