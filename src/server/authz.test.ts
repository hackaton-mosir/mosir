import { describe, expect, it } from "vitest";
import { can, facilityScope, type Permission, type StaffActor } from "./authz";

// Each row mirrors §3 of the login plan: operator, school administrator.
const matrix: [Permission, boolean, boolean][] = [
  ["facility.onboard", true, false], ["staff.manage", true, false], ["facility.read", true, true],
  ["facility.settings.write", false, true], ["facility.secrets.write", false, true], ["plan.validate", false, true], ["plan.publish", false, true],
  ["plan.read", true, true], ["reservation.read", true, true], ["reservation.cancel", false, true],
  ["report.read", true, true], ["dispatch.feed", true, false], ["dispatch.alerts", true, false],
  ["dispatch.unlock", true, false], ["dispatch.service_codes", true, false], ["incident.read", true, true],
];
describe("permission matrix", () => {
  it.each(matrix)("%s: operator=%s, school_admin=%s", (permission, operator, school) => {
    expect(can({ id: "operator", role: "operator", schoolId: null }, permission)).toBe(operator);
    expect(can({ id: "director", role: "school_admin", schoolId: "school-31" }, permission)).toBe(school);
  });
  it("scopes schools and refuses an administrator without a school", () => {
    expect(facilityScope({ id: "operator", role: "operator", schoolId: null })).toEqual({});
    expect(facilityScope({ id: "director", role: "school_admin", schoolId: "school-31" })).toEqual({ schoolId: "school-31" });
    expect(() => facilityScope({ id: "director", role: "school_admin", schoolId: null } as StaffActor)).toThrowError(expect.objectContaining({ code: "forbidden" }));
  });
});
