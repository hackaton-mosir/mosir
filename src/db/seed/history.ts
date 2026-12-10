import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "@/src/core/db";
import { addMinutes, instantToLocal } from "@/src/core/time";
import { alert, device, eventLog, occurrence, payment, reservation, resource } from "@/src/db/schema";
import { listFacilities } from "@/src/modules/plans";
import { reportCalendar, sellablePeriods } from "@/src/modules/reports";
import { demoId } from "./structure";

/** Mulberry32: stable demo history, never a source of credentials or security randomness. */
function mulberry32(seed: number) {
  return () => {
    let value = seed += 0x6d2b79f5;
    value = Math.imul(value ^ value >>> 15, value | 1);
    value ^= value + Math.imul(value ^ value >>> 7, value | 61);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

/** Historical fixtures bypass handlers: no old jobs, codes, mails or active calendar entries. */
export async function seedNovemberHistory(db: Db): Promise<void> {
  const random = mulberry32(42);
  const facilities = (await listFacilities(db)).filter(facility => facility.model.booking.types.length > 0);
  await db.transaction(async tx => {
    const reservations: (typeof reservation.$inferInsert)[] = [];
    const terms: (typeof occurrence.$inferInsert)[] = [];
    const payments: (typeof payment.$inferInsert)[] = [];
    const alerts: (typeof alert.$inferInsert)[] = [];
    const events: (typeof eventLog.$inferInsert)[] = [];
    let sequence = 0;
    for (const [index, facility] of facilities.entries()) {
      const model = facility.model;
      const [asset] = await tx.select().from(resource).where(eq(resource.facilityId, facility.id)).orderBy(resource.name);
      const [hardware] = await tx.select().from(device).where(eq(device.facilityId, facility.id)).orderBy(device.name);
      if (!asset || !hardware) throw new Error(`Missing history resources for ${facility.slug}`);
      const rates = model.settings[model.pricing.settingKey].default as { days: number[]; from: string; to: string; price_per_hour: number }[];
      for (const window of sellablePeriods("2026-11", reportCalendar(model))) {
        const minutes = model.booking.slotMinutes;
        for (let start = window.start; addMinutes(start, minutes) <= window.end; start = addMinutes(start, minutes)) {
          if (random() > 0.48 + index * 0.04) continue;
          const end = addMinutes(start, minutes);
          let amount = 0;
          for (let minute = 0; minute < minutes; minute += 15) {
            const local = instantToLocal(addMinutes(start, minute));
            const rate = rates.find(rate => rate.days.includes(local.weekday) && rate.from <= local.time && rate.to > local.time);
            if (!rate) throw new Error(`Missing history rate: ${facility.slug} ${start.toISOString()}`);
            amount += rate.price_per_hour / 4;
          }
          const id = demoId(5000 + sequence * 4);
          const termId = demoId(5001 + sequence * 4);
          const paymentId = demoId(5002 + sequence * 4);
          const paidAt = addMinutes(start, -60);
          const correlationId = `s9-history:${id}`;
          sequence++;
          reservations.push({ id, facilityId: facility.id, resourceId: asset.id, planVersionId: facility.planVersionId,
            type: "single", status: "completed", email: null, emailHash: digest(`s9-history:${sequence % 12}`),
            priceAmount: amount, pricingVersion: "s9-history-plan", manageTokenHash: digest(`s9-expired:${id}`),
            manageTokenExpiresAt: end, idempotencyKey: `s9-history:${id}`, confirmedAt: paidAt, createdAt: paidAt });
          terms.push({ id: termId, reservationId: id, startsAt: start, endsAt: end, slotsCount: 1,
            priceAmount: amount, status: "completed", createdAt: paidAt });
          payments.push({ id: paymentId, reservationId: id, provider: "mock", externalId: `s9-history:${paymentId}`,
            amount, status: "paid", paidAt, expiresAt: start, createdAt: paidAt });
          events.push(
            { type: "payment.succeeded", facilityId: facility.id, subjectId: paymentId, occurredAt: paidAt,
              correlationId, payload: { reservationId: id, paymentId, amount } },
            { type: "reservation.confirmed", facilityId: facility.id, subjectId: id, occurredAt: paidAt,
              correlationId, payload: { reservationId: id, occurrences: [{ id: termId, start: start.toISOString(), end: end.toISOString() }] } },
            { type: "occurrence.ended", facilityId: facility.id, subjectId: termId, occurredAt: end,
              correlationId, payload: { reservationId: id, occurrenceId: termId } },
          );
        }
      }
      // Resolved incidents preserve November history without adding alerts to the live dispatcher.
      for (const [typeIndex, type] of ["BRUTE_FORCE", "LOW_BATTERY", "OFFLINE"].entries()) {
        const count = 1 + Math.floor(random() * 3);
        for (let n = 0; n < count; n++) {
          const id = demoId(20000 + index * 100 + typeIndex * 10 + n);
          const openedAt = new Date(`2026-11-${String(4 + index + typeIndex * 6 + n).padStart(2, "0")}T17:00:00Z`);
          const resolvedAt = addMinutes(openedAt, 60);
          const payload = { alertId: id, deviceId: hardware.id, type };
          alerts.push({ id, facilityId: facility.id, deviceId: hardware.id, type,
            severity: type === "BRUTE_FORCE" ? "error" : "warning", status: "resolved", openedAt, resolvedAt, createdAt: openedAt });
          events.push({ type: "alert.opened", facilityId: facility.id, subjectId: hardware.id, occurredAt: openedAt,
            correlationId: `s9-history:${id}`, payload },
          { type: "alert.resolved", facilityId: facility.id, subjectId: hardware.id, occurredAt: resolvedAt,
            correlationId: `s9-history:${id}`, payload });
        }
      }
    }
    // Batched inserts keep /dev reset fast and avoid replaying hundreds of application flows.
    await tx.insert(reservation).values(reservations);
    await tx.insert(occurrence).values(terms);
    await tx.insert(payment).values(payments);
    await tx.insert(alert).values(alerts);
    for (let offset = 0; offset < events.length; offset += 500) await tx.insert(eventLog).values(events.slice(offset, offset + 500));
  });
}
