import type { DamageHistory, IncidentManage } from "@/src/contracts/api/incidents";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { damageReport, incidentCheckIn } from "@/src/db/schema";
import { incidentBookingDetails, incidentOccurrence, incidentPredecessors, incidentReservation } from "@/src/modules/booking";
import { inAccessWindow, photoType, previousOccurrence } from "../domain/rules";
import { reportPhoto, reportsForFacility, reportsForOccurrence } from "../db";

function id(value: string) { if (!z.uuid().safeParse(value).success) throw new DomainError("not_found"); return value; }
async function allowed(ctx: Ctx, token: string, occurrenceId: string) {
  const item = await incidentOccurrence(ctx, token, id(occurrenceId));
  if (!inAccessWindow(ctx.now, item.startsAt, item.endsAt)) throw new DomainError("outside_access_window");
  return item;
}
export async function checkIn(ctx: Ctx, token: string, occurrenceId: string) {
  const item = await allowed(ctx, token, occurrenceId);
  const [inserted] = await ctx.tx.insert(incidentCheckIn).values({ occurrenceId: item.id, checkedInAt: ctx.now }).onConflictDoNothing().returning();
  if (!inserted) throw new DomainError("already_checked_in");
  await ctx.emit("incident.checked_in", { reservationId: item.reservationId, occurrenceId: item.id }, { facilityId: item.facilityId, subjectId: item.id });
}
export async function reportDamage(ctx: Ctx, token: string, occurrenceId: string, description: string, bytes: Buffer) {
  const item = await allowed(ctx, token, occurrenceId);
  const parsed = z.string().trim().min(1).max(1000).safeParse(description);
  if (!parsed.success) throw new DomainError("validation_failed");
  const type = photoType(bytes);
  const previous = previousOccurrence(await incidentPredecessors(ctx.tx, item.facilityId, item.startsAt), item.facilityId, item.startsAt);
  const reportId = newId();
  await ctx.tx.insert(damageReport).values({ id: reportId, facilityId: item.facilityId, occurrenceId: item.id,
    previousOccurrenceId: previous?.id ?? null, reportedAt: ctx.now, description: parsed.data, photo: bytes, photoType: type });
  await ctx.emit("incident.damage_reported", { reportId, reservationId: item.reservationId, occurrenceId: item.id }, { facilityId: item.facilityId, subjectId: reportId });
  return { reportId };
}
export async function manageIncidents(ctx: Ctx, token: string) {
  const row = await incidentReservation(ctx, token);
  const occurrences: IncidentManage["occurrences"] = [];
  for (const item of row.occurrences) {
    const [checked] = await ctx.tx.select().from(incidentCheckIn).where(eq(incidentCheckIn.occurrenceId, item.id));
    occurrences.push({ id: item.id, start: item.startsAt.toISOString(), end: item.endsAt.toISOString(),
      inWindow: ["confirmed", "completed"].includes(row.status) && ["active", "completed"].includes(item.status) && inAccessWindow(ctx.now, item.startsAt, item.endsAt),
      checkedInAt: checked?.checkedInAt.toISOString() ?? null,
      reports: (await reportsForOccurrence(ctx.tx, item.id)).map(r => ({ id: r.id, at: r.at.toISOString(), description: r.description })) });
  }
  return { occurrences };
}
export async function damageHistory(ctx: Ctx, facilityId: string, showEmail: boolean) {
  const reports: DamageHistory["reports"] = [];
  for (const report of await reportsForFacility(ctx.tx, facilityId)) {
    const reporting = await incidentBookingDetails(ctx.tx, report.occurrenceId);
    const previous = report.previousOccurrenceId ? await incidentBookingDetails(ctx.tx, report.previousOccurrenceId) : null;
    reports.push({ id: report.id, at: report.at.toISOString(), description: report.description, reportingShortCode: reporting!.shortCode,
      previous: previous ? { shortCode: previous.shortCode, start: previous.start.toISOString(), end: previous.end.toISOString(),
        ...(showEmail && previous.email !== null ? { email: previous.email } : {}) } : null });
  }
  return { reports };
}
export async function customerPhoto(ctx: Ctx, token: string, reportId: string) {
  const row = await incidentReservation(ctx, token);
  for (const item of row.occurrences) {
    const photo = await reportPhoto(ctx.tx, id(reportId), item.id);
    if (photo) return photo;
  }
  throw new DomainError("not_found");
}
export async function staffPhoto(ctx: Ctx, reportId: string) {
  const photo = await reportPhoto(ctx.tx, id(reportId));
  if (!photo) throw new DomainError("not_found");
  return photo;
}
