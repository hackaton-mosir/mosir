import { and, eq, gt, lt } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import type { DbExecutor } from "@/src/core/db";
import { DomainError } from "@/src/core/errors";
import { addMinutes, instantToLocal, localToInstant } from "@/src/core/time";
import type { ManageView } from "@/src/contracts/api/reservations";
import type { WeekView } from "@/src/contracts/api/panel";
import { calendarEntry, facility, occurrence, reservation } from "@/src/db/schema";
import { freeSlots } from "@/src/modules/calendar";
import { getFacilityById, type FacilityModel } from "@/src/modules/plans";
import { shortCode } from "../domain";
import { findByToken, occurrencesFor, type OccurrenceRow } from "../db";
import { paymentStatusProvider, ticketProvider } from "./ports";
export async function proposals(ctx: Ctx, facilityId: string, model: FacilityModel, item: OccurrenceRow) {
  const days = await freeSlots(ctx, facilityId, instantToLocal(ctx.now, model.timezone).date, 14);
  const slots = days.flatMap((day) => day.slots);
  const duration = +item.endsAt - +item.startsAt;
  return slots.filter((slot) => slot.state === "free" &&
    Array.from({ length: item.slotsCount }, (_, index) => addMinutes(slot.start, index * model.booking.slotMinutes))
      .every((start) => slots.some((candidate) => +candidate.start === +start && candidate.state === "free")))
    .slice(0, 3).map((slot) => ({ start: slot.start.toISOString(), end: new Date(+slot.start + duration).toISOString() }));
}
export async function manageView(ctx: Ctx, token: string): Promise<ManageView> {
  const row = await findByToken(ctx, token, { allowAnonymised: true });
  const record = await getFacilityById(ctx.tx, row.facilityId);
  if (!record) throw new DomainError("not_found");
  const items = await occurrencesFor(ctx.tx, row.id);
  const active = items.filter((item) => item.status === "active");
  const deadlines = active.map((item) => addMinutes(item.startsAt, -record.model.booking.cancelUntilHours * 60));
  const until = deadlines.length ? new Date(Math.min(...deadlines.map(Number))) : undefined;
  const allowed = row.email !== null && row.status === "confirmed" && !!until && ctx.now < until;
  const occurrences = await Promise.all(items.map(async (item) => ({ id: item.id, start: item.startsAt.toISOString(), end: item.endsAt.toISOString(),
    amount: item.priceAmount, status: item.status, ...(item.status === "conflicted" ? { conflict: { note: "Termin koliduje z blokadą szkoły lub operatora",
      decideBy: item.startsAt.toISOString(), proposals: await proposals(ctx, row.facilityId, record.model, item) } } : {}) })));
  return { serverNow: ctx.now.toISOString(), reservation: { id: row.id, shortCode: shortCode(row.id), type: row.type, status: row.status,
    ...(row.email === null ? { anonymised: true } : {}),
    ...(row.status === "expired" ? { expiredReason: row.cancelReason === "school_block" ? "school_block" as const : "no_payment" as const } : {}),
    facility: { slug: record.slug, name: record.model.name, address: record.model.address }, amount: row.priceAmount,
    ...(row.holdExpiresAt ? { holdExpiresAt: row.holdExpiresAt.toISOString() } : {}) }, occurrences,
    payment: await paymentStatusProvider(ctx, row.id), ticket: row.email !== null && row.status === "confirmed" ? await ticketProvider(ctx, row.id) : undefined,
    actions: { pay: row.email !== null && row.status === "held" && !!row.holdExpiresAt && row.holdExpiresAt > ctx.now,
      cancel: { allowed, ...(until ? { until: until.toISOString() } : {}), ...(allowed ? { refundAmount: active.reduce((sum, item) => sum + item.priceAmount, 0) } : {}) } } };
}
export async function weekView(ctx: Ctx, facilityId: string, from: string, to: string): Promise<WeekView> {
  const start = localToInstant(from, "00:00");
  const end = localToInstant(to, "00:00");
  const blocks = await ctx.tx.select().from(calendarEntry).where(and(eq(calendarEntry.facilityId, facilityId), eq(calendarEntry.layer, 0), eq(calendarEntry.active, true), lt(calendarEntry.startsAt, end), gt(calendarEntry.endsAt, start)));
  const rows = await ctx.tx.select({ occurrence, reservation }).from(occurrence).innerJoin(reservation, eq(reservation.id, occurrence.reservationId))
    .where(and(eq(reservation.facilityId, facilityId), lt(occurrence.startsAt, end), gt(occurrence.endsAt, start))).orderBy(occurrence.startsAt);
  return { serverNow: ctx.now.toISOString(), blocks: blocks.map((row) => ({ start: row.startsAt.toISOString(), end: row.endsAt.toISOString(),
    kind: row.kind as "school" | "maintenance", ...(row.publicNote ? { note: row.publicNote } : {}) })),
    occurrences: await Promise.all(rows.map(async ({ occurrence: item, reservation: row }) => ({ id: item.id, reservationId: row.id, reservationShortCode: shortCode(row.id),
      cancellable: row.status === "confirmed" && ["active", "conflicted"].includes(item.status),
      start: item.startsAt.toISOString(), end: item.endsAt.toISOString(), status: item.status,
      paymentStatus: (await paymentStatusProvider(ctx, row.id)).status, ...(row.holdExpiresAt ? { holdExpiresAt: row.holdExpiresAt.toISOString() } : {}) }))) };
}
/** Bieżący i następny potwierdzony termin obiektu (panel dyspozytora). */
export async function currentAndNext(db: DbExecutor | Ctx, facilityId: string, now?: Date) {
  const executor = "tx" in db ? db.tx : db;
  const at = now ?? ("now" in db ? db.now : undefined);
  if (!at) throw new Error("currentAndNext wymaga czasu biznesowego");
  const rows = await executor.select({ occurrence, reservation }).from(occurrence).innerJoin(reservation, eq(reservation.id, occurrence.reservationId))
    .where(and(eq(reservation.facilityId, facilityId), eq(reservation.status, "confirmed"), eq(occurrence.status, "active"), gt(occurrence.endsAt, at))).orderBy(occurrence.startsAt);
  const dto = (row: typeof rows[number] | undefined) => row ? { shortCode: shortCode(row.reservation.id), start: row.occurrence.startsAt.toISOString(), end: row.occurrence.endsAt.toISOString() } : undefined;
  return { current: dto(rows.find((row) => row.occurrence.startsAt <= at)), next: dto(rows.find((row) => row.occurrence.startsAt > at)) };
}
/** Potwierdzone, aktywne terminy nachodzące na [from, to) — światło wyzwalane stanem. */
export async function confirmedSchedule(db: DbExecutor, facilityId: string, from: Date, to: Date) {
  const rows = await db.select({ start: occurrence.startsAt, end: occurrence.endsAt }).from(occurrence).innerJoin(reservation, eq(reservation.id, occurrence.reservationId))
    .where(and(eq(reservation.facilityId, facilityId), eq(reservation.status, "confirmed"), eq(occurrence.status, "active"), lt(occurrence.startsAt, to), gt(occurrence.endsAt, from)))
    .orderBy(occurrence.startsAt);
  return rows;
}
export async function reservationFacilityId(db: DbExecutor, reservationId: string): Promise<string | null> {
  const [row] = await db.select({ facilityId: reservation.facilityId }).from(reservation).where(eq(reservation.id, reservationId));
  return row?.facilityId ?? null;
}
export async function reservationContact(db: DbExecutor, reservationId: string) {
  const [row] = await db.select({ reservation, facility }).from(reservation).innerJoin(facility, eq(facility.id, reservation.facilityId)).where(eq(reservation.id, reservationId));
  if (!row) throw new DomainError("not_found");
  return { email: row.reservation.email, facility: row.facility, occurrences: await occurrencesFor(db, reservationId),
    amount: row.reservation.priceAmount, shortCode: shortCode(row.reservation.id),
    recurring: row.reservation.type === "recurring", cancelReason: row.reservation.cancelReason };
}
