import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { count, inArray } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { db, closeDb, type Db } from "@/src/core/db";
import { withCtx } from "@/src/core/ctx";
import { now, setClock } from "@/src/core/clock";
import { runDueJobs } from "@/src/core/jobs";
import { logger } from "@/src/core/logger";
import { reservation, school } from "@/src/db/schema";
import { hold } from "@/src/modules/booking";
import { ensureSimDevices, simDevices, simSetBattery, simSetConnectivity } from "@/src/modules/access";
import { createMockProvider, createPaymentSession, gatewayPay, processWebhook } from "@/src/modules/payments";
import { demoId, demoNow, seedDemoStructure, ensureDemoStaffPasswords } from "./structure";
import { seedNovemberHistory } from "./history";

// Times are Warsaw local times; ISO instants below are UTC (one hour earlier).
export const demoBookings = [
  { facilitySlug: "orlik-husarska", start: "2026-12-15T17:00:00Z", email: "grupa.sasiedzka@example.com" },
  { facilitySlug: "orlik-husarska", start: "2026-12-15T19:00:00Z", email: "pilkarze.husarska@example.com" },
  { facilitySlug: "orlik-husarska", start: "2026-12-16T17:00:00Z", email: "klub.sokoly@example.com" },
  { facilitySlug: "orlik-husarska", start: "2026-12-17T19:00:00Z", email: "firma.sport@example.com" },
  { facilitySlug: "sala-husarska", start: "2026-12-19T09:00:00Z", email: "klub.orzel@example.com" },
  { facilitySlug: "orlik-krasnicka", start: "2026-12-15T19:00:00Z", email: "grupa.krasnicka@example.com" },
];
const seedKeys = demoBookings.map((_, i) => demoId(200 + i));

/** Demo-only seed. Future bookings use the same holds, signed payments and grants as HTTP. */
export async function runSeed(database: Db = db): Promise<void> {
  bootstrap();
  const [existing] = await database.select({ total: count() }).from(school);
  if (existing.total) {
    const [seeded] = await database.select({ total: count() }).from(reservation).where(inArray(reservation.idempotencyKey, seedKeys));
    if (seeded.total === demoBookings.length) {
      const [history] = await database.select({ total: count() }).from(reservation)
        .where(inArray(reservation.idempotencyKey, [`s9-history:${demoId(5000)}`]));
      if (!history.total) await seedNovemberHistory(database);
      await ensureDemoStaffPasswords(database);
      return; // docker compose up on an existing demo volume
    }
    throw new Error("Demo database is partially populated; run npm run db:reset (DEV_MODULES=1).");
  }
  // The payment adapter reads the database clock, so establish it before the first hold.
  await setClock(demoNow, database);
  const structure = await seedDemoStructure(database);
  await database.transaction(async (tx) => {
    for (const id of Object.values(structure.facilities)) await ensureSimDevices(tx, id);
  });
  await seedNovemberHistory(database);
  const provider = createMockProvider(database);
  for (const [i, input] of demoBookings.entries()) {
    const held = await withCtx({ db: database, now: demoNow }, (ctx) => hold(ctx, {
      ...input, type: "single", slots: 1, termsAccepted: true,
    }, { idempotencyKey: seedKeys[i] }));
    const session = await createPaymentSession(database, held.reservationId, { returnUrl: held.manageUrl });
    if (!session) throw new Error(`Could not create seed payment for ${input.facilitySlug} ${input.start}`);
    const sessionId = new URL(session.paymentUrl).pathname.split("/").at(-1)!;
    await gatewayPay(sessionId, database, async (_url, rawBody, headers) => processWebhook(database, provider, rawBody, headers));
  }
  // Install codes before taking the side entrance offline; existing codes remain in its memory.
  await runDueJobs(await now(database), { db: database });
  const devices = await simDevices(database);
  const sideEntrance = devices.find((d) => d.facilitySlug === "sala-husarska" && d.name === "wejscie_boczne");
  const gate = devices.find((d) => d.facilitySlug === "orlik-krasnicka" && d.name === "brama");
  if (!sideEntrance || !gate) throw new Error("Missing demo incident devices");
  await withCtx({ db: database, now: demoNow }, async (ctx) => {
    await simSetConnectivity(ctx, sideEntrance.id, false);
    await simSetBattery(ctx, gate.id, 18);
    await ctx.schedule({ type: "dispatch.check_offline", payload: {}, runAt: ctx.now,
      dedupeKey: `offline-check:${ctx.now.toISOString()}` });
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runSeed().catch((error: unknown) => { logger.error("Seed failed", { error }); process.exitCode = 1; }).finally(closeDb);
}
