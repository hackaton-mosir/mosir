import { beforeAll, beforeEach, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { withCtx } from "@/src/core/ctx";
import { advance, setClock } from "@/src/core/clock";
import { newId } from "@/src/core/ids";
import { hold, manageView } from "@/src/modules/booking";
import { createMockProvider, createPaymentSession, gatewayFail, gatewayPay, processWebhook } from "@/src/modules/payments";
import { simDevices, simKeypad, ensureSimDevices } from "@/src/modules/access";
import { devMailbox, eventLog, job } from "@/src/db/schema";
import { setupTestDb, truncateAll } from "./helpers/db";
import { demoNow, seedDemoStructure } from "./helpers/demo";

// S1 przez wszystkie moduły podpięte w composition.ts: hold → bramka → webhook z podpisem
// → potwierdzenie → grant i PIN → kod na zamku → bilet mailem → PIN otwiera tylko w oknie.
const db = setupTestDb();
let seed: Awaited<ReturnType<typeof seedDemoStructure>>;
beforeAll(() => bootstrap());
beforeEach(async () => {
  await truncateAll(db);
  seed = await seedDemoStructure(db);
  await db.transaction((tx) => ensureSimDevices(tx, seed.facilities["orlik-husarska"]));
  await setClock(demoNow, db);
});

test("H-S1 (moduły): rezerwacja, płatność, bilet i PIN na bramie w oknie", async () => {
  const held = await withCtx({ db, now: demoNow }, (ctx) => hold(ctx, {
    type: "single", facilitySlug: "orlik-husarska", start: "2026-12-15T18:00:00Z", slots: 1,
    email: "resident@example.test", termsAccepted: true,
  }, { idempotencyKey: newId() }));
  const token = held.manageUrl.split("/").at(-1)!;
  const session = await createPaymentSession(db, held.reservationId, { returnUrl: held.manageUrl });
  expect(session?.paymentUrl).toContain("/dev/bramka/");
  const sessionId = session!.paymentUrl.split("/").at(-1)!;

  const provider = createMockProvider(db);
  await gatewayPay(sessionId, db, async (_url, rawBody, headers) => processWebhook(db, provider, rawBody, headers));

  const view = await withCtx({ db, now: demoNow }, (ctx) => manageView(ctx, token));
  expect(view.reservation.status).toBe("confirmed");
  expect(view.payment.status).toBe("paid");
  expect(view.ticket?.pin).toMatch(/^\d{4}$/);
  const pin = view.ticket!.pin;

  // 18:55 Warszawa: worker wgrał kody, PIN otwiera bramę.
  await advance(115, db);
  const devices = await simDevices(db, "orlik-husarska");
  const gate = devices.find((d) => d.kind === "lock" && (d.codes?.length ?? 0) > 0)!;
  expect(gate).toBeDefined();
  const opened = await withCtx({ db }, (ctx) => simKeypad(ctx, gate.id, pin));
  expect(opened.result).toBe("opened");

  // Bilet trafił do skrzynki z PIN-em, a dziennik i zadania go nie zawierają.
  const mails = await db.select().from(devMailbox);
  expect(mails.some((m) => m.body.includes(pin))).toBe(true);
  const events = await db.select({ payload: eventLog.payload }).from(eventLog);
  expect(JSON.stringify(events)).not.toContain(JSON.stringify(pin));
  const jobs = await db.select({ payload: job.payload }).from(job).where(eq(job.type, "notify.send"));
  expect(JSON.stringify(jobs)).not.toContain(JSON.stringify(pin));

  // 20:10: okno skończyło się o 20:05.
  await advance(75, db);
  const rejected = await withCtx({ db }, (ctx) => simKeypad(ctx, gate.id, pin));
  expect(rejected).toMatchObject({ result: "rejected" });
});

test("odrzucona płatność: „Zapłać” tworzy nową próbę i druga płatność potwierdza rezerwację", async () => {
  const held = await withCtx({ db, now: demoNow }, (ctx) => hold(ctx, {
    type: "single", facilitySlug: "orlik-husarska", start: "2026-12-15T18:00:00Z", slots: 1,
    email: "retry@example.test", termsAccepted: true,
  }, { idempotencyKey: newId() }));
  const token = held.manageUrl.split("/").at(-1)!;
  const provider = createMockProvider(db);
  const deliver = async (_url: string, rawBody: string, headers: Headers) => processWebhook(db, provider, rawBody, headers);

  const first = await createPaymentSession(db, held.reservationId, { returnUrl: held.manageUrl });
  await gatewayFail(first!.paymentUrl.split("/").at(-1)!, db, deliver);
  expect((await withCtx({ db, now: demoNow }, (ctx) => manageView(ctx, token))).reservation.status).toBe("held");

  const retry = await createPaymentSession(db, held.reservationId, { returnUrl: held.manageUrl });
  expect(retry?.paymentUrl).toBeDefined();
  expect(retry!.paymentUrl).not.toBe(first!.paymentUrl);
  await gatewayPay(retry!.paymentUrl.split("/").at(-1)!, db, deliver);
  const view = await withCtx({ db, now: demoNow }, (ctx) => manageView(ctx, token));
  expect(view.reservation.status).toBe("confirmed");
  expect(view.payment.status).toBe("paid");
});
