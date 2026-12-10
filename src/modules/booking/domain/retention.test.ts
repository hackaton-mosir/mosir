import { describe, expect, it } from "vitest";
import { anonymisationDueAt, PERSONAL_DATA_RETENTION_DAYS } from "./retention";

const terminal = new Date("2026-12-20T12:00:00Z");
const completed = (end: string) => ({ status: "completed" as const, endsAt: new Date(end) });
describe("reservation personal data retention", () => {
  it("keeps personal data while held or while any terms remain unresolved", () => {
    for (const status of ["held", "confirmed"] as const) {
      expect(anonymisationDueAt(status, [completed("2026-12-15T19:00:00Z")], terminal)).toBeNull();
    }
  });
  it("is due exactly 30 days after the last occurrence that actually ran", () => {
    expect(PERSONAL_DATA_RETENTION_DAYS).toBe(30);
    expect(anonymisationDueAt("completed", [
      completed("2026-12-20T19:00:00Z"), completed("2026-12-15T19:00:00Z"),
      { status: "cancelled", endsAt: new Date("2027-02-01T19:00:00Z") },
      { status: "rebooked", endsAt: new Date("2027-02-02T19:00:00Z") },
      { status: "refunded", endsAt: new Date("2027-02-03T19:00:00Z") },
    ], terminal)).toEqual(new Date("2027-01-19T19:00:00Z"));
  });
  it.each(["expired", "cancelled"] as const)("uses the %s transition time if the reservation never ran", (status) => {
    expect(anonymisationDueAt(status, [{ status: "cancelled", endsAt: new Date("2027-02-01T19:00:00Z") }], terminal))
      .toEqual(new Date("2027-01-19T12:00:00Z"));
  });
  it("uses the last completed date for a partly used series cancelled later", () => {
    expect(anonymisationDueAt("completed", [completed("2026-12-15T19:00:00Z"),
      { status: "cancelled", endsAt: new Date("2027-02-01T19:00:00Z") }], terminal))
      .toEqual(new Date("2027-01-14T19:00:00Z"));
  });
  it("counts elapsed days in UTC across the Warsaw DST boundary", () => {
    expect(anonymisationDueAt("completed", [completed("2027-03-20T19:00:00Z")], terminal))
      .toEqual(new Date("2027-04-19T19:00:00Z"));
  });
});
