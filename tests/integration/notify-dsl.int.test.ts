import { beforeAll, beforeEach, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { bootstrap } from "@/src/composition";
import { withCtx } from "@/src/core/ctx";
import { runDueJobs } from "@/src/core/jobs";
import { wallNowMs } from "@/src/core/clock";
import { newId } from "@/src/core/ids";
import { devMailbox, engineClock, facility, job, planVersion, school, staffUser } from "@/src/db/schema";
import { compileDsl, type DslModel } from "@/src/modules/dsl";
import {
  runDslMailStep, setMailTransport, setManageTokenProvider, setReservationContactProvider, setTicketProvider,
  type MailMessage, type ReservationContact,
} from "@/src/modules/notify";
import { DevInboxTransport } from "@/src/modules/notify";
import { setupTestDb, truncateAll } from "./helpers/db";
import { createFacility } from "./helpers/fixtures";

const db = setupTestDb();
const base = new Date("2026-12-15T16:00:00Z");
const reservationId = newId();
const occurrence = { id: newId(), start: "2026-12-15T19:00:00.000Z", end: "2026-12-15T20:00:00.000Z" };
const PLAN = `spaces:
  boisko:
    slot: 60m
    devices: [brama]
    sell:
      residents: {}
devices:
  brama: { type: lock, driver: sim, accepts: pin }
messages:
  ticket:
    subject: "Bilet z planu: {{ facility.name }}"
    body: |
      {{ booking.start | date }}, {{ booking.start | time }}
      {{ @button("Otwórz bramę", brama.open) }}
      Kod: {{ @code(ticket.code) }}
  cancelled:
    subject: "Odwołane: {{ facility.name }}, {{ booking.start | date }}"
    body: |
      Cześć {{ customer.name }}!
      Odwołany termin: {{ @dates }}
  po_meczu:
    subject: "Dzięki za grę, {{ booking.start | date }}"
    body: "Brama: {{ @code(ticket.code) }}"
`;
let model: DslModel;
let facilityId: string, schoolId: string;
let contact: ReservationContact;
let sent: MailMessage[];

beforeAll(() => {
  bootstrap();
  const compiled = compileDsl(PLAN);
  if (!compiled.ok) throw new Error(JSON.stringify(compiled.errors));
  model = compiled.model;
});
beforeEach(async () => {
  await truncateAll(db);
  await db.insert(engineClock).values({ id: 1, offsetMs: base.getTime() - wallNowMs() });
  ({ facilityId, schoolId } = await createFacility(db));
  const versionId = newId();
  await db.insert(planVersion).values({ id: versionId, facilityId, number: 1, yaml: PLAN, compiled: { dsl: model }, status: "published", publishedAt: base });
  await db.update(facility).set({ currentPlanVersionId: versionId, name: "Orlik Kraśnicka" }).where(eq(facility.id, facilityId));
  contact = { email: "klient@example.org", shortCode: "ABC123", facilityName: "Orlik Kraśnicka", address: "al. Kraśnicka 1",
    occurrences: [occurrence], amount: 12000, facilityId, recurring: false };
  setReservationContactProvider(async () => contact);
  setTicketProvider(async () => ({ pin: "482913", windows: [{ from: "2026-12-15T18:50:00.000Z", to: "2026-12-15T20:05:00.000Z" }], entryPath: [] }));
  setManageTokenProvider(async () => "private-customer-key");
  // Record what reaches the transport (idempotency keys) while still writing the dev inbox.
  sent = [];
  const inbox = new DevInboxTransport();
  setMailTransport({ send: async (database, message) => { sent.push(message); await inbox.send(database, message); } });
});

const step = (target: string, method: string, args: Record<string, string> = {}) => ({ target, method, args });
const env = (key: string, withReservation = true) => ({ model, facilityId, reservationId: withReservation ? reservationId : null, key });

it("I-ND1: the facility plan's ticket message replaces the built-in ticket, keeps the manage link and goes out once", async () => {
  await withCtx({ db, now: base }, (ctx) => ctx.emit("reservation.confirmed", { reservationId, occurrences: [occurrence] }));
  await runDueJobs(base, { db });
  const [mail] = await db.select().from(devMailbox);
  expect(mail.subject).toBe("Bilet z planu: Orlik Kraśnicka");
  expect(mail.body).toContain("wt 15 gru, 20:00");
  expect(mail.body).toContain("Kod: 482913");
  expect(mail.body).toContain("Otwórz bramę: http://localhost:3000/r/private-customer-key");
  expect(mail.body).toContain("/r/private-customer-key\n"); // erasure anchor
  expect(sent[0]).toMatchObject({ idempotencyKey: `mail:ticket:${reservationId}`, category: "ticket" });
  // Outlook padding comments may surround the label inside the button.
  expect(sent[0].html).toMatch(/<a [^>]*>(?:<!--.*?-->)?Otwórz bramę(?:<!--.*?-->)?<\/a>/);
});

it("I-ND2: customer.notify sends a plan message or a text through the mail transport", async () => {
  await withCtx({ db, now: base }, async (ctx) => {
    expect(await runDslMailStep(ctx, step("customer", "notify", { message: "po_meczu" }), env("booking.ended:r1:0"))).toBe(true);
    expect(await runDslMailStep(ctx, step("customer", "notify", { text: "Hala zamknięta o {{ booking.end | time }}." }), env("booking.started:r2:1"))).toBe(true);
  });
  const mails = await db.select().from(devMailbox).orderBy(devMailbox.subject);
  expect(mails.map((m) => [m.to, m.subject])).toEqual([
    ["klient@example.org", "Dzięki za grę, wt 15 gru"],
    ["klient@example.org", "Wiadomość: Orlik Kraśnicka"],
  ]);
  expect(mails[0].body).toContain("Brama: 482913");
  expect(mails[1].body).toContain("Hala zamknięta o 21:00.");
  expect(mails.every((m) => m.body.includes("/r/private-customer-key\n"))).toBe(true);
  expect(sent.map((m) => m.idempotencyKey)).toEqual(["dsl:booking.ended:r1:0", "dsl:booking.started:r2:1"]);
});

it("I-ND3: customer.notify with a built-in message and ticket.resend reuse the regular ticket job, deduplicated per step", async () => {
  await withCtx({ db, now: base }, async (ctx) => {
    await runDslMailStep(ctx, step("ticket", "resend"), env("admin.action:resend:0"));
    await runDslMailStep(ctx, step("ticket", "resend"), env("admin.action:resend:0")); // retry of the same step
    await runDslMailStep(ctx, step("customer", "notify", { message: "reminder" }), env("rule:x:0"));
  });
  const jobs = await db.select().from(job).where(eq(job.type, "notify.send"));
  expect(jobs.map((j) => j.payload).sort((a, b) => String(a.kind).localeCompare(String(b.kind)))).toEqual([
    { kind: "reminder", reservationId, key: "rule:x:0" },
    { kind: "ticket", reservationId, key: "admin.action:resend:0" },
  ]);
  await runDueJobs(base, { db });
  expect(sent.map((m) => m.idempotencyKey).sort()).toEqual([`mail:reminder:${reservationId}:rule:x:0`, `mail:ticket:${reservationId}:admin.action:resend:0`]);
});

it("I-ND4: admin.notify mails the owning school's admins and dispatcher.notify the MOSiR operators", async () => {
  const otherSchool = newId();
  await db.insert(school).values({ id: otherSchool, slug: otherSchool, name: "Other", address: "Lublin" });
  await db.insert(staffUser).values([
    { id: newId(), email: "dyrektor@sp.pl", name: "Dyrektor", role: "school_admin", schoolId },
    { id: newId(), email: "inna@sp.pl", name: "Inna szkoła", role: "school_admin", schoolId: otherSchool },
    { id: newId(), email: "dyspozytor@mosir.pl", name: "Dyspozytor", role: "operator" },
  ]);
  await withCtx({ db, now: base }, async (ctx) => {
    await runDslMailStep(ctx, step("admin", "notify", { text: "Sprzątanie po {{ booking.end | time }}." }), env("booking.ended:sprzatanie:0"));
    await runDslMailStep(ctx, step("dispatcher", "notify", { text: "Brama w {{ facility.name }} offline." }), env("brama.failed:alarm:0", false));
  });
  const mails = await db.select().from(devMailbox).orderBy(devMailbox.to);
  expect(mails.map((m) => m.to)).toEqual(["dyrektor@sp.pl", "dyspozytor@mosir.pl"]);
  expect(mails[0]).toMatchObject({ subject: "Orlik Kraśnicka: powiadomienie" });
  expect(mails[0].body).toContain("Sprzątanie po 21:00.");
  expect(mails[0].body).toContain("Rezerwacja: ABC123");
  expect(mails[0].body).not.toContain("private-customer-key");
  expect(mails[1].body).toContain("Brama w Orlik Kraśnicka offline.");
  expect(mails[1].body).toContain("/dyspozytor");
});

it("I-ND5: non-mail steps are left to the interpreter; anonymised customers get nothing; missing booking is an error", async () => {
  await withCtx({ db, now: base }, async (ctx) => {
    expect(await runDslMailStep(ctx, step("brama", "open"), env("k"))).toBe(false);
    expect(await runDslMailStep(ctx, step("dispatcher", "alert", { text: "x" }), env("k"))).toBe(false);
    contact = { ...contact, email: null };
    expect(await runDslMailStep(ctx, step("customer", "notify", { text: "x" }), env("k"))).toBe(true);
    await expect(runDslMailStep(ctx, step("customer", "notify", { text: "x" }), env("k", false))).rejects.toThrow("brak rezerwacji");
  });
  expect(await db.select().from(devMailbox)).toHaveLength(0);
});

it("I-ND6: a plan's cancelled message names the cancelled dates, although no occurrence is active any more", async () => {
  contact = { ...contact, occurrences: [], allOccurrences: [occurrence] };
  await withCtx({ db, now: base }, (ctx) => ctx.emit("reservation.cancelled", { reservationId, occurrenceIds: [occurrence.id], by: "customer", reason: "cancelled" }));
  await runDueJobs(base, { db });
  const [mail] = await db.select().from(devMailbox);
  expect(mail.subject).toBe("Odwołane: Orlik Kraśnicka, wt 15 gru");
  expect(mail.body).toContain("Cześć!\nOdwołany termin:\nwt 15 gru, 20:00–21:00");
});
