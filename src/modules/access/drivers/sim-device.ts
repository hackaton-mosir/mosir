import { PIN_PATTERN } from "@/src/contracts/access";
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { wallNowMs } from "@/src/core/clock";
import type { DbExecutor } from "@/src/core/db";
import { newId } from "@/src/core/ids";
import { DomainError } from "@/src/core/errors";
import { getEnv } from "@/src/core/env";
import { simCode, simDevice } from "@/src/db/schema";
import { pinLookup } from "../domain";
import { DeviceOfflineError, CapacityExceededError } from "../driver";
import { LOCK_COMMAND_MAX_AGE_MS, openLockCommand, type LockEnvelope } from "../domain/lock-channel";

// The simulated receiver remembers authenticated nonces across driver/transaction instances.
// This is process-local simulator state, not persistent hardware replay protection.
const received = new Map<string, Map<string, number>>();

export async function receiveSimCommand(database: DbExecutor, deviceId: string, envelope: LockEnvelope) {
  const now = wallNowMs();
  for (const [id, nonces] of received) {
    for (const [nonce, expires] of nonces) if (expires < now) nonces.delete(nonce);
    if (!nonces.size) received.delete(id);
  }
  const nonces = received.get(deviceId) ?? new Map<string, number>();
  const command = openLockCommand(getEnv().LOCK_CHANNEL_SECRET, deviceId, envelope, now, new Set(nonces.keys()));
  // Consume before the first await: concurrent deliveries cannot apply a nonce twice.
  nonces.set(envelope.nonce, envelope.issuedAt + LOCK_COMMAND_MAX_AGE_MS);
  received.set(deviceId, nonces);
  const device = { id: deviceId };
  async function online(id: string) {
    await database.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`sim:${id}`}, 0))`);
    const [row] = await database.select().from(simDevice).where(eq(simDevice.deviceId, id)).for("update");
    if (!row) throw new DomainError("not_found");
    if (!row.online) throw new DeviceOfflineError();
  }
  switch (command.type) {
    case "installCode": {
      const code = { ...command, from: new Date(command.from), to: new Date(command.to) };
      await online(device.id);
      if (!(code.from < code.to) || !PIN_PATTERN.test(code.pin)) throw new DomainError("validation_failed");
      const lookup = pinLookup(getEnv().PIN_LOOKUP_SECRET, code.pin);
      const ref = code.ref ?? createHash("sha256").update(`${device.id}:${code.pin}:${code.from.toISOString()}:${code.to.toISOString()}`).digest("hex");
      const [existing] = await database.select().from(simCode).where(eq(simCode.ref, ref));
      if (existing) {
        if (existing.deviceId !== device.id || existing.pinLookup !== lookup || +existing.validFrom !== +code.from || +existing.validTo !== +code.to) throw new DomainError("validation_failed");
        return { ref };
      }
      const codes = await database.select({ id: simCode.id }).from(simCode).where(eq(simCode.deviceId, device.id));
      if (codes.length >= 150) throw new CapacityExceededError();
      await database.insert(simCode).values({ id: newId(), deviceId: device.id, pinLookup: lookup, validFrom: code.from, validTo: code.to, ref });
      return { ref };
    }
    case "removeCode": await online(device.id); await database.delete(simCode).where(and(eq(simCode.ref, command.ref), eq(simCode.deviceId, device.id))); return;
    case "remoteUnlock": {
      if (!command.reason.trim()) throw new DomainError("validation_failed");
      await online(device.id); await database.update(simDevice).set({ locked: false }).where(eq(simDevice.deviceId, device.id));
      return;
    }
    case "setSwitch": await online(device.id); await database.update(simDevice).set({ switchOn: command.on }).where(eq(simDevice.deviceId, device.id)); return;
  }
}
