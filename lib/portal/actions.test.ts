import { beforeEach, describe, expect, it, vi } from "vitest";

// Boundaries only: the server-side portal facade and Next's cache/redirect runtime.
const portal = vi.hoisted(() => ({
  createReservation: vi.fn(),
  previewSeries: vi.fn(),
  payReservation: vi.fn(),
  cancelReservation: vi.fn(),
  rebookReservation: vi.fn(),
  refundReservationOccurrence: vi.fn(),
}));
const revalidatePath = vi.hoisted(() => vi.fn());
// Next's redirect() never returns: it throws. Mimic that so the code after it cannot run.
const redirect = vi.hoisted(() => vi.fn((url: string) => { throw new Error(`NEXT_REDIRECT:${url}`); }));

vi.mock("@/src/server/portal", () => portal);
vi.mock("next/cache", () => ({ revalidatePath }));
vi.mock("next/navigation", () => ({ redirect }));

import { createReservationAction, manageReservationAction, payAndReturnAction, previewSeriesAction } from "./actions";

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
};
const input = { slug: "orlik-husarska", start: "2026-12-15T18:00:00.000Z", slots: 1, email: "a@example.test", consent: true, idempotencyKey: "k1" };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("createReservationAction", () => {
  it("returns the created reservation and refreshes the facility page, search and home", async () => {
    portal.createReservation.mockResolvedValue({ token: "abc" });
    await expect(createReservationAction(input)).resolves.toEqual({ token: "abc" });
    expect(portal.createReservation).toHaveBeenCalledWith(input);
    expect(revalidatePath.mock.calls.map(([path]) => path).sort()).toEqual(["/", "/o/orlik-husarska", "/szukaj"]);
  });

  it("returns a business error as-is without refreshing any page", async () => {
    portal.createReservation.mockResolvedValue({ error: "slot_taken" });
    await expect(createReservationAction(input)).resolves.toEqual({ error: "slot_taken" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("previewSeriesAction", () => {
  it("passes the slug and request through and returns the preview", async () => {
    const request = { from: "2026-12-15", to: "2027-01-15", weekdays: ["2"], time: "18:00" };
    portal.previewSeries.mockResolvedValue({ occurrences: [] });
    await expect(previewSeriesAction("orlik-husarska", request as never)).resolves.toEqual({ occurrences: [] });
    expect(portal.previewSeries).toHaveBeenCalledWith("orlik-husarska", request);
  });
});

describe("payAndReturnAction", () => {
  it("sends the guest to the payment gateway when the payment can start", async () => {
    portal.payReservation.mockResolvedValue({ paymentUrl: "https://pay.example.test/s/1" });
    await expect(payAndReturnAction("tok")).rejects.toThrow("NEXT_REDIRECT:https://pay.example.test/s/1");
  });

  it("returns the guest to the reservation with the error code when it cannot be paid", async () => {
    portal.payReservation.mockResolvedValue({ error: "hold_expired" });
    await expect(payAndReturnAction("tok")).rejects.toThrow("NEXT_REDIRECT:/r/tok?error=hold_expired");
  });
});

describe("manageReservationAction", () => {
  it("cancels the whole reservation and returns to it without an error", async () => {
    portal.cancelReservation.mockResolvedValue({ ok: true });
    await expect(manageReservationAction("tok", form({ operation: "cancel" }))).rejects.toThrow("NEXT_REDIRECT:/r/tok");
    expect(portal.cancelReservation).toHaveBeenCalledWith("tok");
    expect(revalidatePath.mock.calls.map(([path]) => path).sort()).toEqual(["/r/tok", "/szukaj"]);
  });

  it("moves one occurrence to the requested start", async () => {
    portal.rebookReservation.mockResolvedValue({ ok: true });
    const data = form({ operation: "rebook", occurrenceId: "occ1", start: "2026-12-16T18:00:00.000Z" });
    await expect(manageReservationAction("tok", data)).rejects.toThrow("NEXT_REDIRECT:/r/tok");
    expect(portal.rebookReservation).toHaveBeenCalledWith("tok", "occ1", "2026-12-16T18:00:00.000Z");
  });

  it("refunds one occurrence", async () => {
    portal.refundReservationOccurrence.mockResolvedValue({ ok: true });
    await expect(manageReservationAction("tok", form({ operation: "refund", occurrenceId: "occ2" }))).rejects.toThrow("NEXT_REDIRECT:/r/tok");
    expect(portal.refundReservationOccurrence).toHaveBeenCalledWith("tok", "occ2");
  });

  it("shows the business error on the reservation page", async () => {
    portal.cancelReservation.mockResolvedValue({ error: "wrong_status" });
    await expect(manageReservationAction("tok", form({ operation: "cancel" }))).rejects.toThrow("NEXT_REDIRECT:/r/tok?error=wrong_status");
  });

  it("rejects an unknown or missing operation without touching the reservation", async () => {
    await expect(manageReservationAction("tok", form({ operation: "delete" }))).rejects.toThrow("NEXT_REDIRECT:/r/tok?error=validation_failed");
    await expect(manageReservationAction("tok", form({}))).rejects.toThrow("NEXT_REDIRECT:/r/tok?error=validation_failed");
    for (const fn of Object.values(portal)) expect(fn).not.toHaveBeenCalled();
  });

  it("treats a missing occurrence id as empty rather than 'undefined'", async () => {
    portal.refundReservationOccurrence.mockResolvedValue({ ok: true });
    await expect(manageReservationAction("tok", form({ operation: "refund" }))).rejects.toThrow("NEXT_REDIRECT:/r/tok");
    expect(portal.refundReservationOccurrence).toHaveBeenCalledWith("tok", "");
  });
});
