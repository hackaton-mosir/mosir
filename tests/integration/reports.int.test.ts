import { beforeEach, expect, test } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { runSeed } from "@/src/db/seed";
import { eventLog, occurrence, payment, reservation, settingValue } from "@/src/db/schema";
import { monthlyReport } from "@/src/modules/reports";
import { setupTestDb, truncateAll } from "./helpers/db";
import { demoId } from "./helpers/demo";

const db = setupTestDb();
beforeEach(async () => { await truncateAll(db); await runSeed(db); });

test("S9 November history has stable totals across all five facilities and repeated seeds", async () => {
  const report = await monthlyReport(db, "2026-11", {});
  expect(report.facilities.map(row => [row.slug, row.bookedHours, row.sellableHours, row.revenueGrosze, row.incidentCount])).toEqual([
    ["basen-rury", 132, 279, 1848000, 6], ["orlik-husarska", 122, 252, 1216000, 6],
    ["orlik-krasnicka", 135, 252, 1407000, 5], ["sala-husarska", 150, 279, 1650000, 8],
    ["sala-rury", 172.5, 279, 1638750, 6],
  ]);
  expect(report.totals).toMatchObject({ bookedHours: 711.5, sellableHours: 1341, revenueGrosze: 7759750,
    incidents: { BRUTE_FORCE: 10, LOW_BATTERY: 8, OFFLINE: 13 }, incidentCount: 31 });
  expect(report.totals.utilisationPct).toBeCloseTo(53.05741984);
  expect(report.baseline).toMatchObject({ bookedHours: 287, revenueGrosze: 3053000, incidentCount: 28 });
  expect(report.utilisationChangePp).toBeCloseTo(31.65548098);
  expect(report.bookedHoursChangePct).toBeCloseTo(147.90940767);
  expect(await db.select().from(reservation).where(eq(reservation.status, "completed"))).toHaveLength(604);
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
  expect(report.totals).toMatchObject({ bookedHours: 272, revenueGrosze: 2866000, incidentCount: 14, sellableHours: 531 });
  expect(report.baseline?.bookedHours).toBe(130);
  expect((await monthlyReport(db, "2026-10", {})).totals).toMatchObject({ bookedHours: 0, revenueGrosze: 0, incidentCount: 0 });
});


test("capacity uses the latest operator settings and school blocks rather than plan defaults alone", async () => {
  const before = await monthlyReport(db, "2026-11", { schoolId: demoId(1) });
  await db.insert(settingValue).values([
    { id: demoId(30001), facilityId: demoId(100), key: "godziny_operatora", version: 2,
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
