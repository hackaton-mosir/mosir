import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { POST } from "@/app/api/v1/my-reservations/route";
import { bootstrap } from "@/src/composition";
import { now } from "@/src/core/clock";
import { runDueJobs } from "@/src/core/jobs";
import { newId } from "@/src/core/ids";
import { createReservation, getReservation } from "@/src/server/portal";
import { getGatewaySession } from "@/src/modules/payments";
import { DevInboxTransport, setMailTransport } from "@/src/modules/notify";
import { recoveryEmailHash, manageTokenFor } from "@/src/modules/booking";
import { devMailbox, engineClock, job, occurrence, recoveryLimit, reservation } from "@/src/db/schema";
import { setupTestDb, truncateAll } from "./helpers/db";
import { seedDemoStructure, demoNow } from "./helpers/demo";

const db = setupTestDb();
const email = "recovery@example.test";
let ip: string;
beforeEach(async () => {
  bootstrap();
  setMailTransport(new DevInboxTransport());
  await truncateAll(db);
  await seedDemoStructure(db);
  await db.insert(engineClock).values({ id: 1, offsetMs: +demoNow - Date.now() });
  ip = newId();
});
afterEach(() => vi.restoreAllMocks());
function request(address = email, clientIp = ip) {
  return POST(new Request("http://localhost:3000/api/v1/my-reservations", {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": clientIp },
    body: JSON.stringify({ email: address }),
  }));
}
async function held(address = email, start = "2026-12-15T18:00:00Z") {
  const result = await createReservation({ slug: "orlik-husarska", start, slots: 1, email: address,
    consent: true, idempotencyKey: newId() });
  if ("error" in result) throw new Error(result.message);
  return { ...result, id: (await getReservation(result.token))!.id };
}
async function drain() { return runDueJobs(await now(db), { db }); }
async function recoveryJobs() { return (await db.select().from(job)).filter((j) => j.type === "notify.reservation_links"); }
function tokens(body: string) { return [...body.matchAll(/\/r\/([A-Za-z0-9_-]{43})/g)].map((m) => m[1]); }

it("returns exactly the same 202 for known/unknown email, queues no plaintext and sends only to the known address", async () => {
  const booking = await held();
  const known = await request("  RECOVERY@example.test  ");
  const unknown = await request("unknown@example.test");
  expect(known.status).toBe(202); expect(unknown.status).toBe(202);
  expect(await known.json()).toEqual(await unknown.json());
  expect(known.headers.get("set-cookie")).toBeNull();
  expect(known.headers.get("cache-control")).toBe("no-store");
  expect(await db.select().from(devMailbox)).toHaveLength(0);
  const jobs = await recoveryJobs();
  expect(jobs).toHaveLength(2);
  expect(jobs[0].payload).toMatchObject({ emailHash: recoveryEmailHash(email) });
  expect(JSON.stringify(jobs)).not.toContain(email);
  expect(JSON.stringify(await db.select().from(recoveryLimit))).not.toContain(email);
  await drain();
  const mails = await db.select().from(devMailbox);
  expect(mails).toHaveLength(1); expect(mails[0].to).toBe(email);
  expect(mails[0].subject).toBe("Twoje rezerwacje · Sport po dzwonku");
  expect(mails[0].body).toContain("Orlik przy ul. Husarskiej");
  expect(mails[0].body).toContain("wt 15 gru, 19:00–20:00");
  const [token] = tokens(mails[0].body);
  // The /r/[token] page uses the same portal adapter, with the real token lookup.
  expect(await getReservation(token)).toMatchObject({ id: booking.id });
  expect(token).not.toBe(booking.token);
  expect(await getReservation(booking.token)).toBeNull();
  expect(await manageTokenFor(db, booking.id)).toBe(token);
  const gateway = await getGatewaySession(booking.paymentUrl.split("/").at(-1)!, db);
  expect(gateway.returnUrl).toBe(`/r/${token}`);
});

it("sends one mail with one link per reservation, including one link for a whole club series", async () => {
  const single = await held();
  const club = await createReservation({ slug: "sala-husarska", start: "", slots: 1, email, consent: true, idempotencyKey: newId(),
    series: { weekdays: [2], timeFrom: "18:00", slots: 1, dateFrom: "2026-12-15", dateTo: "2026-12-22",
      expectedStarts: ["2026-12-15T17:00:00Z", "2026-12-22T17:00:00Z"] } });
  if ("error" in club) throw new Error(club.message);
  const clubId = (await getReservation(club.token))!.id;
  await request(); await drain();
  const mails = await db.select().from(devMailbox);
  expect(mails).toHaveLength(1);
  const links = tokens(mails[0].body);
  expect(links).toHaveLength(2);
  const views = await Promise.all(links.map(getReservation));
  expect(views.map((v) => v!.id).sort()).toEqual([single.id, clubId].sort());
  expect(views.find((v) => v!.id === clubId)!.occurrences).toHaveLength(2);
});

it("atomically allows at most five requests per normalized email across IPs; limited responses remain 202", async () => {
  const responses = await Promise.all(Array.from({ length: 8 }, (_, i) => request(i % 2 ? email.toUpperCase() : email, newId())));
  expect(responses.map((r) => r.status)).toEqual(Array(8).fill(202));
  const bodies = await Promise.all(responses.map((r) => r.text()));
  expect(new Set(bodies).size).toBe(1);
  expect(await recoveryJobs()).toHaveLength(5);
  await db.update(engineClock).set({ offsetMs: +demoNow + 61 * 60_000 - Date.now() });
  expect((await request(email, newId())).status).toBe(202);
  expect(await recoveryJobs()).toHaveLength(5); // Advancing the demo clock cannot reset the wall-time limit.
  expect((await db.select().from(recoveryLimit)).find((r) => r.key.startsWith("email:"))!.count).toBe(5);
  await db.update(recoveryLimit).set({ expiresAt: new Date(Date.now() - 1) });
  await request();
  expect(await recoveryJobs()).toHaveLength(6);
});

it("limits one IP to twenty requests/hour across email addresses", async () => {
  for (let i = 0; i < 22; i++) expect((await request(`person${i}@example.test`)).status).toBe(202);
  expect(await recoveryJobs()).toHaveLength(20);
  await request("fresh@example.test", newId());
  expect(await recoveryJobs()).toHaveLength(21);
});

it("recovers recent history but skips reservations older than 30 days or anonymised before the worker runs", async () => {
  const recent = await held();
  const old = await held(email, "2026-12-16T18:00:00Z");
  const erased = await held("erased@example.test", "2026-12-17T18:00:00Z");
  await db.update(reservation).set({ status: "completed", manageTokenExpiresAt: new Date("2026-12-01T00:00:00Z") });
  await db.update(occurrence).set({ startsAt: new Date(+demoNow - 29 * 86400_000 - 3600_000), endsAt: new Date(+demoNow - 29 * 86400_000) })
    .where(eq(occurrence.reservationId, recent.id));
  await db.update(occurrence).set({ startsAt: new Date(+demoNow - 31 * 86400_000 - 3600_000), endsAt: new Date(+demoNow - 31 * 86400_000) })
    .where(eq(occurrence.reservationId, old.id));
  await request(); await request("erased@example.test");
  await db.update(reservation).set({ email: null }).where(eq(reservation.id, erased.id));
  await drain();
  const mails = await db.select().from(devMailbox);
  expect(mails).toHaveLength(1);
  const recovered = tokens(mails[0].body);
  expect(recovered).toHaveLength(1);
  expect(await getReservation(recovered[0])).toMatchObject({ id: recent.id });
});

it("rolls back rotation when mail fails, retries with the same idempotency key and removes obsolete dev links", async () => {
  const booking = await held();
  const transport = new DevInboxTransport();
  const send = vi.spyOn(transport, "send").mockRejectedValueOnce(new Error("Mail unavailable"));
  setMailTransport(transport);
  await request(); await drain();
  expect(await getReservation(booking.token)).not.toBeNull();
  expect(await db.select().from(devMailbox)).toHaveLength(0);
  const [queued] = await recoveryJobs();
  expect(queued.attempts).toBe(1);
  await db.update(job).set({ retryAfter: null }).where(eq(job.id, queued.id));
  await drain();
  expect(send.mock.calls[0][1].idempotencyKey).toBe(send.mock.calls[1][1].idempotencyKey);
  expect(send.mock.calls[0][1].body).toBe(send.mock.calls[1][1].body);
  const firstToken = tokens((await db.select().from(devMailbox))[0].body)[0];
  await request(); await drain();
  const mails = await db.select().from(devMailbox);
  expect(mails).toHaveLength(1);
  expect(mails[0].body).not.toContain(firstToken);
  expect(await getReservation(firstToken)).toBeNull();
  expect(await getReservation(tokens(mails[0].body)[0])).not.toBeNull();
});

it("rejects malformed email before queueing work", async () => {
  expect((await request("bad")).status).toBe(400);
  expect(await recoveryJobs()).toHaveLength(0);
});
