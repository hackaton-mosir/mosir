import { beforeEach, expect, test } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { runSeed } from "@/src/db/seed";
import { eventLog, occurrence, payment, reservation, settingValue } from "@/src/db/schema";
import { monthlyReport } from "@/src/modules/reports";
import { listFacilities } from "@/src/modules/plans";
import { setupTestDb, truncateAll } from "./helpers/db";
import { demoId } from "./helpers/demo";

const db = setupTestDb();
beforeEach(async () => { await truncateAll(db); await runSeed(db); });

test("facilities with sales disabled have no history and do not enter pilot totals or baseline", async () => {
  const disabled = (await listFacilities(db)).filter(record => !record.model.booking.types.length);
  expect(disabled).toHaveLength(1);
  const report = await monthlyReport(db, "2026-11", {});
  for (const record of disabled) {
    expect(await db.select().from(reservation).where(eq(reservation.facilityId, record.id))).toEqual([]);
    expect(report.facilities.map(row => row.id)).not.toContain(record.id);
  }
  expect(report.totals.sellableHours).toBe(1062);
  expect(report.baseline).toMatchObject({ bookedHours: 247, sellableHours: 1062, revenueGrosze: 2493000, incidentCount: 25 });
});

test("S9 November history has stable totals across four sellable facilities and repeated seeds", async () => {
  const report = await monthlyReport(db, "2026-11", {});
  expect(report.facilities.map(row => [row.slug, row.bookedHours, row.sellableHours, row.revenueGrosze, row.incidentCount])).toEqual([
    ["orlik-husarska", 125, 252, 1256000, 5],
    ["orlik-krasnicka", 127, 252, 1338000, 7], ["sala-husarska", 136.5, 279, 1501500, 6],
    ["sala-rury", 163.5, 279, 1553250, 4],
  ]);
  expect(report.totals).toMatchObject({ bookedHours: 552, sellableHours: 1062, revenueGrosze: 5648750,
    incidents: { TAMPER: 0, BRUTE_FORCE: 7, LOW_BATTERY: 8, OFFLINE: 7 }, incidentCount: 22 });
  expect(report.totals.operatingCostGrosze).toBe(1354732);
  expect(report.totals.resultGrosze).toBe(4294018);
  expect(report.totals.costPerSellableHourGrosze).toBeCloseTo(1354732 / 1062);
  expect(report.totals.costPerBookedHourGrosze).toBeCloseTo(1354732 / 552);
  expect(report.totals.operatingCostGrosze).toBe(report.facilities.reduce((sum, row) => sum + row.operatingCostGrosze, 0));
  expect(report.totals.utilisationPct).toBeCloseTo(51.97740113);
  expect(report.baseline).toMatchObject({ bookedHours: 247, revenueGrosze: 2493000, incidentCount: 25 });
  expect(report.utilisationChangePp).toBeCloseTo(28.71939736);
  expect(report.bookedHoursChangePct).toBeCloseTo(123.48178138);
  expect(await db.select().from(reservation).where(eq(reservation.status, "completed"))).toHaveLength(452);
  await runSeed(db);
  expect(await monthlyReport(db, "2026-11", {})).toEqual(report);
  await truncateAll(db);
  await runSeed(db);
  expect(await monthlyReport(db, "2026-11", {})).toEqual(report);
});

test("projection requires completion evidence and a settled payment; duplicate events do not inflate totals", async () => {
  const before = await monthlyReport(db, "2026-11", {});
  const [event] = await db.select().from(eventLog).where(eq(eventLog.type, "occurrence.ended")).limit(1);
  const { id: _id, ...copy } = event;
  void _id;
  await db.insert(eventLog).values(copy);
  expect(await monthlyReport(db, "2026-11", {})).toEqual(before);
  const termId = event.payload.occurrenceId as string;
  const [term] = await db.select().from(occurrence).where(eq(occurrence.id, termId));
  await db.delete(eventLog).where(and(eq(eventLog.type, "occurrence.ended"), sql`${eventLog.payload}->>'occurrenceId' = ${termId}`));
  const after = await monthlyReport(db, "2026-11", {});
  expect(after.totals.bookedHours).toBe(before.totals.bookedHours - (+term.endsAt - +term.startsAt) / 3600000);
  expect(after.totals.revenueGrosze).toBe(before.totals.revenueGrosze - term.priceAmount);
  await db.insert(eventLog).values(copy);
  await db.update(payment).set({ status: "refunded" }).where(eq(payment.reservationId, term.reservationId));
  expect((await monthlyReport(db, "2026-11", {})).totals).toEqual(after.totals);
});

test("school scope covers totals, baselines and incidents and a month without history stays empty", async () => {
  const report = await monthlyReport(db, "2026-11", { schoolId: demoId(1) });
  expect(report.facilities.map(row => row.slug)).toEqual(["orlik-husarska", "sala-husarska"]);
  expect(report.totals).toMatchObject({ bookedHours: 261.5, revenueGrosze: 2757500, incidentCount: 11, sellableHours: 531 });
  expect(report.baseline?.bookedHours).toBe(130);
  expect((await monthlyReport(db, "2026-10", {})).totals).toMatchObject({ bookedHours: 0, revenueGrosze: 0, incidentCount: 0 });
});


test("capacity uses the latest operator settings and school blocks rather than plan defaults alone", async () => {
  const before = await monthlyReport(db, "2026-11", { schoolId: demoId(1) });
  await db.insert(settingValue).values([
    { id: demoId(30001), facilityId: demoId(100), key: "godziny_dostepnosci", version: 2,
      value: [{ days: [1, 2, 3, 4, 5], from: "17:00", to: "22:00" }, { days: [6, 7], from: "08:00", to: "22:00" }] },
    { id: demoId(30002), facilityId: demoId(100), key: "blokady_szkoly", version: 2,
      value: [{ id: demoId(30003), from: "2026-11-02T18:00", to: "2026-11-02T20:00" }] },
  ]);
  const after = await monthlyReport(db, "2026-11", { schoolId: demoId(1) });
  expect(after.facilities[0].sellableHours).toBe(229); // 252 - 21 weekday hours - 2 school hours
  expect(after.totals.sellableHours).toBe(before.totals.sellableHours - 23);
  expect(after.facilities[1].sellableHours).toBe(before.facilities[1].sellableHours);
  expect(after.totals.bookedHours).toBe(before.totals.bookedHours);
});
