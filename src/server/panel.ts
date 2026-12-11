import { z } from "zod";
import { and, desc, eq, gt, lte } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import type { FeedEvent, StaffCancelRequest } from "@/src/contracts/api";
import { eventLog, school } from "@/src/db/schema";
import { listFacilities } from "@/src/modules/plans";
import { cancelByStaff, reservationFacilityId } from "@/src/modules/booking";
import type { Session } from "./session";
import { facilityScope, requireFacility, type Permission } from "./authz";

export function staffActor(session: Session | null) {
  if (!session) throw new DomainError("unauthorized");
  return { id: session.userId, role: session.role, schoolId: session.schoolId };
}

export async function staffFacility(ctx: Ctx, id: string, session: Session | null, permission: Permission = "facility.read") {
  return requireFacility(ctx, staffActor(session), id, permission);
}

export async function panelFacilities(ctx: Ctx, session: Session | null) {
  const actor = staffActor(session);
  const scope = facilityScope(actor);
  const facilities = (await listFacilities(ctx.tx)).filter((item) => !scope.schoolId || item.schoolId === scope.schoolId);
  const schools = await ctx.tx.select().from(school);
  return { items: facilities.map((item) => ({
    id: item.id, slug: item.slug, name: item.model.name, type: item.model.type,
    schoolName: schools.find((owner) => owner.id === item.schoolId)?.name ?? "",
  })) };
}

// Text uses event type alone: staff feeds never expose customer emails, tokens or PINs.
const descriptions: Record<string, [FeedEvent["severity"], string]> = {
  "reservation.held": ["info", "Termin zablokowany na czas płatności."],
  "reservation.confirmed": ["success", "Rezerwacja potwierdzona."],
  "reservation.expired": ["info", "Rezerwacja wygasła. Termin wrócił do puli."],
  "reservation.cancelled": ["warning", "Rezerwacja anulowana."],
  "reservation.conflicted": ["warning", "Rezerwacja wymaga zmiany terminu."],
  "occurrence.rebooked": ["success", "Termin rezerwacji zmieniony."],
  "occurrence.completed": ["info", "Termin rezerwacji zakończony."],
  "settings.changed": ["info", "Ustawienia obiektu zmienione."],
  "plan.published": ["info", "Opublikowano nową wersję planu obiektu."],
  "secret.changed": ["info", "Zmieniono sekret integracji obiektu."],
  "calendar.conflict_detected": ["warning", "Blokada koliduje z rezerwacją."],
  "credentials.accepted": ["success", "Kod dostępu zaakceptowany."],
  "credentials.rejected": ["warning", "Próba wejścia odrzucona."],
  "device.tampered": ["error", "Naruszenie zamka."],
  "lock.passage_changed": ["info", "Zmieniono tryb stałego otwarcia zamka."],
  "lock.opened": ["success", "Zamek otwarty."],
  "device.battery_reported": ["info", "Odczyt poziomu baterii urządzenia."],
  "device.offline": ["warning", "Urządzenie utraciło łączność."],
  "device.online": ["success", "Urządzenie odzyskało łączność."],
  "alert.opened": ["warning", "Nowy alert urządzenia."],
  "alert.acknowledged": ["info", "Alert przyjęty do obsługi."],
  "alert.resolved": ["success", "Alert zamknięty."],
  "intercom.called": ["info", "Wywołanie z domofonu."],
  "light.on": ["info", "Oświetlenie włączone."],
  "light.off": ["info", "Oświetlenie wyłączone."],
};

export async function staffCancellation(ctx: Ctx, id: string, input: StaffCancelRequest, session: Session | null) {
  staffActor(session);
  if (!z.uuid().safeParse(id).success) throw new DomainError("not_found");
  const facilityId = await reservationFacilityId(ctx.tx, id);
  if (!facilityId) throw new DomainError("not_found");
  await staffFacility(ctx, facilityId, session);
  return cancelByStaff(ctx, id, input);
}

export async function panelEvents(ctx: Ctx, id: string, session: Session | null, since?: string) {
  const { id: facilityId } = await staffFacility(ctx, id, session);
  const rows = await ctx.tx.select({ id: eventLog.id, at: eventLog.occurredAt, type: eventLog.type }).from(eventLog)
    .where(and(eq(eventLog.facilityId, facilityId), since ? gt(eventLog.occurredAt, new Date(since)) : undefined, lte(eventLog.occurredAt, ctx.now)))
    .orderBy(desc(eventLog.occurredAt), desc(eventLog.id)).limit(200);
  return { events: rows.map((row): FeedEvent => {
    const [severity, text] = descriptions[row.type] ?? ["info", "Zdarzenie w historii obiektu."];
    return { id: String(row.id), at: row.at.toISOString(), type: row.type, severity, text };
  }) };
}
