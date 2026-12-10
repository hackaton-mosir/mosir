import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture, fixtureReservation, installTrackB, TEST_NOW } from "./helpers/access-fixtures";
import { withCtx } from "@/src/core/ctx";
import { runDueJobs } from "@/src/core/jobs";
import { getEnv } from "@/src/core/env";
import { setClock } from "@/src/core/clock";
import * as ids from "@/src/core/ids";
import { accessGrant, accessPoint, credentialAssignment, eventLog, job, occurrence, reservation, simCode } from "@/src/db/schema";
import { issueServiceCode, simDevices, simKeypad, simSetConnectivity } from "@/src/modules/access";
import { choosePin, isWeakPin } from "@/src/modules/access/domain";
import { feed } from "@/src/modules/dispatch";

const database = setupTestDb();
const actor = { kind: "staff" as const, id: ids.newId() };
const at = <T>(time: Date, fn: Parameters<typeof withCtx<T>>[1]) => withCtx({ db: database, now: time, actor, correlationId: "service-tests" }, fn);
const expires = new Date(+TEST_NOW + 30 * 60_000);
let dispose: () => void;
beforeAll(() => { dispose = installTrackB(); });
afterAll(() => dispose());
beforeEach(() => truncateAll(database));

async function prepare() {
  const fixture = await accessFixture(database);
  const points = await database.select().from(accessPoint).where(eq(accessPoint.facilityId, fixture.facilityId)).orderBy(accessPoint.position);
  expect(points.length).toBeGreaterThan(1);
  const input = { facilityId: fixture.facilityId, accessPointId: points[0].id, reason: "  Wymiana baterii  " };
  return { fixture, points, input };
}

describe("service access codes (I-D6 / S7)", () => {
  it("issues a 30-minute grant without a reservation, opens only the selected point and removes it at expiry", async () => {
    const { points, input } = await prepare();
    const result = await at(TEST_NOW, ctx => issueServiceCode(ctx, input));
    expect(result.pin).toMatch(/^\d{4}$/);
    expect(isWeakPin(result.pin)).toBe(false);
    expect(result.expiresAt).toBe(expires.toISOString());
    expect(await database.select().from(reservation)).toHaveLength(0);
    expect(await database.select().from(occurrence)).toHaveLength(0);
    const [grant] = await database.select().from(accessGrant);
    expect(grant).toMatchObject({ kind: "service", reservationId: null, status: "active" });
    expect(JSON.stringify(grant)).not.toContain(JSON.stringify(result.pin));
    expect(await database.select().from(credentialAssignment)).toMatchObject([
      { occurrenceId: null, accessPointId: points[0].id, windowStart: TEST_NOW, windowEnd: expires, status: "to_install" },
    ]);
    await runDueJobs(TEST_NOW, { db: database });
    const memory = await database.select().from(simCode);
    expect(memory).toMatchObject([{ deviceId: points[0].deviceId, pinLookup: grant.pinLookup }]);
    expect(memory[0].pinLookup).not.toBe(result.pin);
    expect(await at(new Date(+TEST_NOW - 1), ctx => simKeypad(ctx, points[0].deviceId, result.pin))).toEqual({ result: "rejected", reason: "outside_window" });
    expect(await at(TEST_NOW, ctx => simKeypad(ctx, points[0].deviceId, result.pin))).toEqual({ result: "opened" });
    expect(await at(TEST_NOW, ctx => simKeypad(ctx, points[1].deviceId, result.pin))).toEqual({ result: "rejected", reason: "unknown_code" });
    expect(await at(new Date(+expires - 1), ctx => simKeypad(ctx, points[0].deviceId, result.pin))).toEqual({ result: "opened" });
    expect(await at(expires, ctx => simKeypad(ctx, points[0].deviceId, result.pin))).toEqual({ result: "rejected", reason: "outside_window" });
    await setClock(expires, database);
    expect(await database.select().from(simCode)).toHaveLength(0);
    expect(await database.select().from(credentialAssignment)).toMatchObject([{ status: "removed" }]);
    expect(await database.select().from(accessGrant)).toMatchObject([{ status: "expired" }]);
    expect(await at(expires, ctx => simKeypad(ctx, points[0].deviceId, result.pin))).toEqual({ result: "rejected", reason: "unknown_code" });
  });

  it("audits actor and reason without exposing the PIN in events, jobs, simulator responses or the dispatcher feed", async () => {
    const { input } = await prepare();
    const result = await at(TEST_NOW, ctx => issueServiceCode(ctx, input));
    await runDueJobs(TEST_NOW, { db: database });
    const events = await database.select().from(eventLog);
    expect(events.find(row => row.type === "access.service_code_issued")).toMatchObject({
      actor, facilityId: input.facilityId, subjectId: result.grantId,
      payload: { operatorId: actor.id, reason: "Wymiana baterii", accessPointId: input.accessPointId },
    });
    expect(JSON.stringify(events)).not.toContain(JSON.stringify(result.pin));
    expect(JSON.stringify(await database.select().from(job))).not.toContain(JSON.stringify(result.pin));
    const devices = await simDevices(database);
    expect(devices.flatMap(d => d.codes)).toMatchObject([{ label: "Kod serwisowy" }]);
    expect(JSON.stringify(devices)).not.toContain(JSON.stringify(result.pin));
    const response = await at(TEST_NOW, ctx => feed(ctx, { since: new Date(+TEST_NOW - 1) }));
    expect(response.events.find(row => row.type === "access.service_code_issued")?.text).toBe("Operator wydał kod serwisowy na 30 minut do jednego punktu dostępu");
    expect(JSON.stringify(response)).not.toContain(JSON.stringify(result.pin));
    expect(JSON.stringify(response)).not.toContain("Wymiana baterii");
  });

  it("installs a pending code when an offline lock returns within the window", async () => {
    const { points, input } = await prepare();
    await at(TEST_NOW, ctx => simSetConnectivity(ctx, points[0].deviceId, false));
    const result = await at(TEST_NOW, ctx => issueServiceCode(ctx, input));
    await runDueJobs(TEST_NOW, { db: database });
    expect(await database.select().from(simCode)).toHaveLength(0);
    expect(await database.select().from(credentialAssignment)).toMatchObject([{ status: "to_install" }]);
    const restored = new Date(+TEST_NOW + 60_000);
    await setClock(restored, database);
    await at(restored, ctx => simSetConnectivity(ctx, points[0].deviceId, true));
    await runDueJobs(restored, { db: database });
    expect(await at(restored, ctx => simKeypad(ctx, points[0].deviceId, result.pin))).toEqual({ result: "opened" });
    await setClock(expires, database);
    expect(await database.select().from(simCode)).toHaveLength(0);
  });

  it("never installs an expired code when the lock was offline for the whole window", async () => {
    const { points, input } = await prepare();
    await at(TEST_NOW, ctx => simSetConnectivity(ctx, points[0].deviceId, false));
    await at(TEST_NOW, ctx => issueServiceCode(ctx, input));
    await runDueJobs(TEST_NOW, { db: database });
    await setClock(expires, database);
    await at(expires, ctx => simSetConnectivity(ctx, points[0].deviceId, true));
    await runDueJobs(expires, { db: database });
    expect(await database.select().from(simCode)).toHaveLength(0);
    expect(await database.select().from(credentialAssignment)).toMatchObject([{ status: "removed" }]);
    expect(await database.select().from(eventLog).where(eq(eventLog.type, "access.code_installed"))).toHaveLength(0);
    expect(await database.select().from(accessGrant)).toMatchObject([{ status: "expired" }]);
  });

  it("an installed offline code expires locally and is removed after connectivity returns", async () => {
    const { points, input } = await prepare();
    const result = await at(TEST_NOW, ctx => issueServiceCode(ctx, input));
    await runDueJobs(TEST_NOW, { db: database });
    await at(TEST_NOW, ctx => simSetConnectivity(ctx, points[0].deviceId, false));
    expect(await at(TEST_NOW, ctx => simKeypad(ctx, points[0].deviceId, result.pin))).toEqual({ result: "opened" });
    await setClock(expires, database);
    expect(await database.select().from(simCode)).toHaveLength(1);
    expect(await at(expires, ctx => simKeypad(ctx, points[0].deviceId, result.pin))).toEqual({ result: "rejected", reason: "outside_window" });
    await at(expires, ctx => simSetConnectivity(ctx, points[0].deviceId, true));
    await runDueJobs(expires, { db: database });
    expect(await database.select().from(simCode)).toHaveLength(0);
  });

  it("uses reservation PIN collision avoidance on the selected device", async () => {
    const { input, fixture } = await prepare();
    const booking = await fixtureReservation(database, fixture);
    await booking.emitHeld(); await booking.confirm();
    const grantId = ids.newId();
    const choice = choosePin({ secret: getEnv().PIN_SECRET_V1, grantId, startVersion: 1, length: 4,
      lookupSecret: getEnv().PIN_LOOKUP_SECRET, taken: new Set() });
    await database.update(credentialAssignment).set({ pinLookup: choice.lookup });
    const spy = vi.spyOn(ids, "newId").mockReturnValueOnce(grantId);
    let result;
    try { result = await at(TEST_NOW, ctx => issueServiceCode(ctx, input)); }
    finally { spy.mockRestore(); }
    expect(result.pin).not.toBe(choice.pin);
    const [grant] = await database.select().from(accessGrant).where(eq(accessGrant.id, grantId));
    expect(grant.pinVersion).toBeGreaterThan(choice.pinVersion);
  });

  it("requires a reason and a staff actor, and rejects points outside the facility", async () => {
    const { input } = await prepare();
    for (const reason of ["", "  ", "x".repeat(1001)]) {
      await expect(at(TEST_NOW, ctx => issueServiceCode(ctx, { ...input, reason }))).rejects.toMatchObject({ code: "validation_failed" });
    }
    await expect(withCtx({ db: database, now: TEST_NOW }, ctx => issueServiceCode(ctx, input))).rejects.toMatchObject({ code: "forbidden" });
    await expect(at(TEST_NOW, ctx => issueServiceCode(ctx, { ...input, facilityId: ids.newId() }))).rejects.toMatchObject({ code: "not_found" });
    expect(await database.select().from(accessGrant)).toHaveLength(0);
  });
});
