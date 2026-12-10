import { expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { advance, setClock } from "@/src/core/clock";
import { AvailabilityResponseSchema } from "@/src/contracts/api";
import { accessGrant, eventLog } from "@/src/db/schema";
import { GET as availability } from "@/app/api/v1/facilities/[slug]/availability/route";
import { httpSetup, keypad, locks, manageHttp, params, payHttp, request, reserveHttp, responseBody, tokenOf } from "./helpers";

const { db } = httpSetup();
async function available() {
  return AvailabilityResponseSchema.parse(await responseBody(await availability(
    request("facilities/orlik-husarska/availability?from=2026-12-15&days=1"), params({ slug: "orlik-husarska" }),
  )));
}

test("H-S1: availability → hold → signed payment → manage ticket → both locks open only in window", async () => {
  const before = await available();
  expect(before.days[0].slots.find((slot) => slot.start === "2026-12-15T18:00:00.000Z")?.state).toBe("free");
  const held = await reserveHttp();
  expect(held.amount).toBe(12000);
  expect((await available()).days[0].slots.find((slot) => slot.start === held.occurrences[0].start)?.state).toBe("taken");
  await payHttp(db, held.paymentUrl);
  const view = await manageHttp(tokenOf(held));
  expect(view.reservation.status).toBe("confirmed");
  expect(view.payment.status).toBe("paid");
  expect(view.ticket?.entryPath).toHaveLength(2);
  const pin = view.ticket!.pin;
  expect(pin).toMatch(/^\d{4}$/);
  await setClock(new Date("2026-12-15T17:55:00Z"), db);
  const entryLocks = await locks(db, "orlik-husarska");
  expect(entryLocks).toHaveLength(2);
  for (const device of entryLocks) expect(await keypad(db, device.id, pin)).toEqual({ result: "opened" });
  const events = await db.select({ payload: eventLog.payload }).from(eventLog);
  expect(JSON.stringify(events)).not.toContain(JSON.stringify(pin));
  expect(JSON.stringify(events)).not.toContain("resident@example.test");
  await setClock(new Date("2026-12-15T19:06:00Z"), db);
  for (const device of entryLocks) expect(await keypad(db, device.id, pin)).toMatchObject({ result: "rejected" });
});

test("H-S2: after 15 minutes manage is expired, availability is free and no code reaches the locks", async () => {
  const held = await reserveHttp();
  expect((await manageHttp(tokenOf(held))).ticket).toBeUndefined();
  await advance(15, db);
  const view = await manageHttp(tokenOf(held));
  expect(view.reservation).toMatchObject({ status: "expired", expiredReason: "no_payment" });
  expect(view.payment.status).toBe("expired");
  expect(view.ticket).toBeUndefined();
  expect(view.actions.pay).toBe(false);
  expect((await available()).days[0].slots.find((slot) => slot.start === held.occurrences[0].start)?.state).toBe("free");
  expect((await locks(db, "orlik-husarska")).every((device) => !device.codes?.length)).toBe(true);
  const grants = await db.select().from(accessGrant).where(eq(accessGrant.reservationId, held.reservationId));
  expect(grants).toHaveLength(1);
  expect(grants[0].status).toBe("revoked");
});
