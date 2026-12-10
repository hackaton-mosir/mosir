import { describe, expect, it } from "vitest";
import { countdownDeadline, portalError, reservationModel, slotModel } from "./core";
import type { ManageView } from "@/src/contracts/api/reservations";
const view: ManageView = {
  serverNow: "2026-12-15T16:00:00Z",
  reservation: { id: "r1", shortCode: "ABC", type: "recurring", status: "confirmed", facility: { slug: "sala-husarska", name: "Sala", address: "Husarska" }, amount: 12001 },
  occurrences: [
    { id: "old", start: "2026-12-15T17:00:00Z", end: "2026-12-15T18:30:00Z", amount: 6000, status: "rebooked" },
    { id: "new", start: "2026-12-17T17:00:00Z", end: "2026-12-17T18:30:00Z", amount: 6001, status: "active" },
    { id: "conflict", start: "2026-12-19T09:00:00Z", end: "2026-12-19T10:30:00Z", amount: 0, status: "conflicted", conflict: { note: "Dzień otwarty", decideBy: "2026-12-19T09:00:00Z", proposals: [{ start: "2026-12-20T09:00:00Z", end: "2026-12-20T10:30:00Z" }] } },
  ],
  payment: { status: "partially_refunded", refundedAmount: 123 },
  ticket: { pin: "001234", windows: [{ from: "2026-12-17T16:50:00Z", to: "2026-12-17T18:35:00Z" }], entryPath: ["Wejście", "Sala"] },
  actions: { pay: false, cancel: { allowed: true, until: "2026-12-16T17:00:00Z", refundAmount: 6001 } },
};
describe("backend portal projections", () => {
  it("preserves monetary precision, leading PIN zeroes, windows and occurrence decisions", () => {
    const r = reservationModel(view, "secret", "facility", 90);
    expect(r).toMatchObject({ start: view.occurrences[1].start, priceGrosze: 12001, slots: 1, pin: "001234", refundedAmount: 123, paymentStatus: "partially_refunded", status: "confirmed" });
    expect(r.windows).toEqual(view.ticket!.windows);
    expect(r.occurrences[2].conflict).toEqual(view.occurrences[2].conflict);
    expect(r.actions).toEqual(view.actions);
  });
  it("does not fabricate a PIN or validity for held/expired reservations", () => {
    const r = reservationModel({ ...view, reservation: { ...view.reservation, status: "expired" }, ticket: undefined }, "token", "facility", 90);
    expect(r.pin).toBe(""); expect(r.windows).toEqual([]); expect(r.validFrom).toBe("");
  });
  it("hides a PIN when all occurrence windows were revoked by a school conflict", () => {
    const r = reservationModel({ ...view, ticket: { ...view.ticket!, windows: [] } }, "token", "facility", 90);
    expect(r.pin).toBe(""); expect(r.validFrom).toBe("");
  });
  it.each(["free", "taken", "school", "maintenance", "closed", "too_soon"] as const)("maps %s slots with public notes and integer grosze", state => {
    expect(slotModel({ start: "2026-12-15T18:00:00Z", end: "2026-12-15T19:00:00Z", state, amount: 12001, note: "Jasełka" })).toMatchObject({ state, priceGrosze: 12001, price: 120.01, note: "Jasełka" });
  });
  it("calibrates a demo business clock to a skewed browser and recalibrates after a jump", () => {
    const received = Date.parse("2026-12-10T11:00:00Z");
    const expiry = "2026-12-15T16:15:00Z";
    expect(countdownDeadline(expiry, view.serverNow, received) - received).toBe(900_000);
    expect(countdownDeadline(expiry, "2026-12-15T16:14:00Z", received) - received).toBe(60_000);
    expect(countdownDeadline(expiry, expiry, received)).toBe(received);
  });
  it("places validation errors by fields and removes backend template placeholders", () => {
    expect(portalError("terms_required").details).toHaveProperty("consent");
    expect(portalError("invalid_email").details).toHaveProperty("email");
    for (const code of ["too_many_slots", "too_many_holds", "too_soon", "too_far", "too_few_occurrences", "maintenance", "too_late"] as const) expect(portalError(code).message).not.toContain("{");
  });
});
