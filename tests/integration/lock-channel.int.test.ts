import { beforeEach, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setupTestDb, truncateAll } from "./helpers/db";
import { accessFixture } from "./helpers/access-fixtures";
import { getEnv } from "@/src/core/env";
import { wallNowMs } from "@/src/core/clock";
import { simDevice } from "@/src/db/schema";
import { sealLockCommand, LockChannelError } from "@/src/modules/access/domain/lock-channel";
import { receiveSimCommand } from "@/src/modules/access/drivers/sim-device";
import { createSimDriver } from "@/src/modules/access/drivers/sim";

const database = setupTestDb();
beforeEach(() => truncateAll(database));

it("rejects tampering and replay before changing simulated hardware", async () => {
  const fixture = await accessFixture(database);
  const deviceId = [...fixture.deviceIds.values()][0];
  const envelope = sealLockCommand(getEnv().LOCK_CHANNEL_SECRET, deviceId, { type: "remoteUnlock", reason: "Interwencja" }, wallNowMs());
  const state = async () => (await database.select().from(simDevice).where(eq(simDevice.deviceId, deviceId)))[0];
  const mac = (envelope.mac[0] === "0" ? "1" : "0") + envelope.mac.slice(1);
  await expect(receiveSimCommand(database, deviceId, { ...envelope, mac })).rejects.toBeInstanceOf(LockChannelError);
  expect((await state()).locked).toBe(true);
  await database.transaction(tx => receiveSimCommand(tx, deviceId, envelope));
  expect((await state()).locked).toBe(false);
  // Replay state belongs to the device receiver, surviving a new transaction/driver.
  await database.update(simDevice).set({ locked: true }).where(eq(simDevice.deviceId, deviceId));
  await expect(database.transaction(tx => receiveSimCommand(tx, deviceId, envelope))).rejects.toBeInstanceOf(LockChannelError);
  expect((await state()).locked).toBe(true);
  await database.transaction(tx => createSimDriver(tx).remoteUnlock({ id: deviceId }, "Nowa komenda"));
  expect((await state()).locked).toBe(false);
});
