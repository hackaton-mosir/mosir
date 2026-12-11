import { describe, expect, it } from "vitest";
import * as api from "./index";

const now = "2026-12-15T16:00:00Z";
const start = "2026-12-15T18:00:00Z";
const end = "2026-12-15T19:00:00Z";
const serverNow = now;
const pointId = "00000000-0000-4000-8000-000000000001";
const slot = { start, end, state: "free", amount: 12050 };
const card = {
  slug: "orlik-husarska", name: "Orlik Husarska", type: "orlik",
  school: { name: "SP 31", district: "Czuby" }, address: "Husarska 5", district: "Czuby",
  disciplines: ["piłka nożna"], amenities: ["światło"], photoHue: 120,
  priceFromPerHour: 12000, slotMinutes: 30, maxSlots: 4, bookable: true, nextFree: [slot],
};
const occurrence = { id: "occ-1", start, end, amount: 12050 };
const manage = {
  serverNow,
  reservation: {
    id: "res-1", shortCode: "ABC234", type: "single", status: "confirmed",
    facility: { slug: card.slug, name: card.name, address: card.address }, amount: 12050,
  },
  occurrences: [{ ...occurrence, status: "active" }],
  payment: { status: "paid", refundedAmount: 0 },
  ticket: { pin: "583104", windows: [{ from: start, to: end }], entryPath: ["Brama — wpisz PIN"] },
  actions: { pay: false, cancel: { allowed: true, until: start, refundAmount: 12050 } },
};
const simDevice = {
  id: "dev-1", name: "Brama", facilitySlug: card.slug, kind: "lock",
  online: true, locked: true, batteryPct: 18,
  codes: [{ ref: "grant-1", from: start, to: end, label: "ABC234" }],
};

describe("frozen API response contracts", () => {
  it("parses facility cards and details", () => {
    expect(api.FacilitiesResponseSchema.parse({ serverNow, items: [card] }).items[0].slug).toBe(card.slug);
    expect(api.FacilityDetailResponseSchema.parse({
      ...card, serverNow, description: "Orlik po lekcjach", mapPin: { x: 25, y: 70 },
      entryPath: ["Brama"], bookingTypes: ["single", "recurring"],
      leadMinutes: 30, horizonDays: 30, seriesHorizonDays: 180, holdMinutes: 15,
    }).holdMinutes).toBe(15);
  });

  it("parses availability and series previews", () => {
    expect(api.AvailabilityResponseSchema.parse({
      serverNow, days: [{ date: "2026-12-15", slots: [slot] }],
    }).days).toHaveLength(1);
    expect(api.SeriesPreviewResponseSchema.parse({
      serverNow, occurrences: [slot], freeCount: 1, totalAmount: 12050,
    }).totalAmount).toBe(12050);
  });

  it("parses a held reservation and manage actions", () => {
    expect(api.CreateReservationResponseSchema.parse({
      serverNow, reservationId: "res-1", shortCode: "ABC234", status: "held",
      holdExpiresAt: "2026-12-15T16:15:00Z", amount: 12050,
      occurrences: [occurrence], manageUrl: "/r/token", paymentUrl: null,
    }).paymentUrl).toBeNull();
    expect(api.ManageViewSchema.parse(manage).ticket?.pin).toBe("583104");
    expect(api.PayResponseSchema.parse({ serverNow, paymentUrl: "/dev/bramka/session" }).paymentUrl)
      .toBe("/dev/bramka/session");
    expect(api.CancelResponseSchema.parse({ serverNow, refundAmount: 12050 }).refundAmount).toBe(12050);
    expect(api.RebookResponseSchema.parse(manage)).toEqual(manage);
    expect(api.RefundResponseSchema.parse(manage)).toEqual(manage);
  });

  it("parses settings, optimistic updates and week view", () => {
    expect(api.SettingsResponseSchema.parse({ serverNow, items: [{
      key: "hold", type: "duration", label: "Czas na zapłatę", owner: "operator",
      editable: true, value: 15, version: 1, limits: { min: 5, max: 30 },
    }], calendar: {
      timezone: "Europe/Warsaw", schoolWeekly: [{ days: [1, 2, 3, 4, 5], from: "08:00", to: "15:00" }],
      keys: { schoolBlocks: ["blokady_szkoly"], maintenance: "przerwy_serwisowe", schoolDaysOff: null, operatorHours: "godziny_dostepnosci" },
    } }).items[0].value).toBe(15);
    expect(() => api.SettingsResponseSchema.parse({ serverNow, items: [] })).toThrow();
    expect(api.UpdateSettingResponseSchema.parse({ serverNow, version: 2, conflicts: 1 }).conflicts).toBe(1);
    expect(api.WeekViewSchema.parse({
      serverNow, blocks: [{ start, end, kind: "school", note: "Dzień otwarty" }],
      occurrences: [{ id: "occ-1", reservationId: "res-1", reservationShortCode: "ABC234", cancellable: true, start, end,
        status: "conflicted", paymentStatus: "paid" }],
    }).blocks).toHaveLength(1);
  });

  it("parses dispatcher overview and feed", () => {
    expect(api.DispatchOverviewSchema.parse({
      serverNow, kpis: { date: "2026-12-15", bookedHours: 2, revenueGrosze: 12000, startedOccurrences: 1, attendedOccurrences: 1, damageReports: 0, openAlerts: 1 },
      facilities: [{ slug: card.slug, name: card.name, light: "off",
        accessPoints: [{ id: pointId, deviceName: "Brama", online: true }],
        devices: [{ id: "dev-1", name: "Brama", online: true, batteryPct: 18 }] }],
      alerts: [{ id: "alert-1", type: "LOW_BATTERY", severity: "warning", facilitySlug: card.slug,
        deviceName: "Brama", openedAt: now, status: "open" }], intercomCalls: [],
    }).alerts[0].type).toBe("LOW_BATTERY");
    expect(api.DispatchFeedResponseSchema.parse({
      serverNow, events: [{ id: "evt-1", at: now, type: "alert.opened", severity: "warning",
        text: "Niska bateria: Brama (18%)" }],
    }).events[0].text).toContain("18%");
  });

  it("parses clock/reset and simulator responses without exposing PINs", () => {
    expect(api.ClockResponseSchema.parse({ serverNow, now, offsetMinutes: 15 }).now).toBe(now);
    expect(api.ClockChangeResponseSchema.parse({ serverNow, from: now, to: start, jobsRun: 3 }).jobsRun).toBe(3);
    expect(api.ResetResponseSchema.parse({ serverNow, now }).now).toBe(now);
    expect(api.SimDevicesResponseSchema.parse({ serverNow, devices: [simDevice] }).devices).toHaveLength(1);
    expect(api.KeypadResponseSchema.parse({ serverNow, result: "rejected", reason: "unknown_code" }).result)
      .toBe("rejected");
    expect(api.SimDeviceSchema.safeParse({ ...simDevice,
      codes: [{ ...simDevice.codes[0], pin: "583104" }],
    }).success).toBe(false);
  });
});

const series = { weekdays: [2, 4], timeFrom: "18:00", slots: 3, dateFrom: "2026-12-15", dateTo: "2027-01-28" };
const single = { type: "single", facilitySlug: card.slug, start, slots: 2, email: "test@example.org", termsAccepted: true };
const requestSamples = [
  ["facilities", api.FacilitiesQuerySchema, { type: "orlik", date: "2026-12-15" }],
  ["availability", api.AvailabilityQuerySchema, { from: "2026-12-15", days: "7" }],
  ["series", api.SeriesPreviewRequestSchema, series],
  ["single hold", api.CreateReservationRequestSchema, single],
  ["recurring hold", api.CreateReservationRequestSchema, { ...single, ...series,
    type: "recurring", start: undefined, expectedStarts: [start] }],
  ["pay", api.PayRequestSchema, {}], ["cancel", api.CancelRequestSchema, { occurrenceIds: ["occ-1"] }],
  ["rebook", api.RebookRequestSchema, { start }], ["refund", api.RefundRequestSchema, {}],
  ["webhook", api.PaymentWebhookRequestSchema, { eventId: "evt-1", externalId: "mock-1",
    status: "paid", amount: 12050, currency: "PLN" }],
  ["setting", api.UpdateSettingRequestSchema, { value: 15, expectedVersion: 1 }],
  ["week", api.WeekViewQuerySchema, { from: "2026-12-15", to: "2026-12-22" }],
  ["feed", api.DispatchFeedQuerySchema, { since: now }],
  ["unlock", api.UnlockRequestSchema, { reason: "Pomoc mieszkańcowi" }],
  ["service code", api.ServiceCodeRequestSchema, { accessPointId: pointId, reason: "Wymiana baterii" }],
  ["clock", api.SetClockRequestSchema, { set: start }],
  ["advance", api.AdvanceClockRequestSchema, { minutes: 15 }],
  ["reset", api.ResetRequestSchema, {}], ["sim devices", api.SimDevicesQuerySchema, { facility: card.slug }],
  ["keypad", api.KeypadRequestSchema, { pin: "000000" }],
  ["connectivity", api.ConnectivityRequestSchema, { online: false }],
  ["battery", api.BatteryRequestSchema, { pct: 18 }],
  ["intercom", api.IntercomRequestSchema, {}], ["gateway", api.GatewayActionRequestSchema, {}],
] as const;

describe("request validation", () => {
  it.each(requestSamples)("%s rejects unknown fields", (_name, schema, sample) => {
    // Omit start entirely from the recurring branch, rather than passing undefined.
    const clean = Object.fromEntries(Object.entries(sample).filter(([, value]) => value !== undefined));
    expect(schema.safeParse(clean).success).toBe(true);
    expect(schema.safeParse({ ...clean, unexpected: true }).success).toBe(false);
  });

  it("requires consent, valid email, positive slots and integer grosze", () => {
    expect(api.CreateReservationRequestSchema.safeParse({ ...single, termsAccepted: false }).success).toBe(false);
    expect(api.CreateReservationRequestSchema.safeParse({ ...single, email: "bad" }).success).toBe(false);
    expect(api.CreateReservationRequestSchema.safeParse({ ...single, slots: 0 }).success).toBe(false);
    expect(api.AmountSchema.safeParse(120.5).success).toBe(false);
    expect(api.AmountSchema.safeParse(-1).success).toBe(false);
  });

  it("enforces UTC timestamps, real local dates, ISO weekdays and the 14-day query bound", () => {
    expect(api.UtcInstantSchema.safeParse("2026-12-15T19:00:00+01:00").success).toBe(false);
    expect(api.LocalDateSchema.safeParse("2026-02-30").success).toBe(false);
    expect(api.SeriesPreviewRequestSchema.safeParse({ ...series, weekdays: [0] }).success).toBe(false);
    expect(api.SeriesPreviewRequestSchema.safeParse({ ...series, weekdays: [2, 2] }).success).toBe(false);
    expect(api.SeriesPreviewRequestSchema.safeParse({ ...series, timeFrom: "24:00" }).success).toBe(false);
    expect(api.AvailabilityQuerySchema.safeParse({ from: "2026-12-15", days: 15 }).success).toBe(false);
  });
});
