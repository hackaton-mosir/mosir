import { PIN_PATTERN } from "@/src/contracts/access";
import { createHash } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import { newId } from "@/src/core/ids";
import { DomainError } from "@/src/core/errors";
import { getEnv } from "@/src/core/env";
import { simCode, simDevice } from "@/src/db/schema";
import { pinLookup } from "../domain";
import { DeviceOfflineError, CapacityExceededError, type DeviceDriver } from "../driver";

export function createSimDriver(database: DbExecutor): DeviceDriver {
  async function online(id: string) {
    await database.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`sim:${id}`}, 0))`);
    const [row] = await database.select().from(simDevice).where(eq(simDevice.deviceId, id)).for("update");
    if (!row) throw new DomainError("not_found");
    if (!row.online) throw new DeviceOfflineError();
  }
  return {
    id: "sim", capabilities: { timedCodes: true, maxCodes: 150, switch: true, intercom: true },
    async installCode(device, code) {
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
    },
    async removeCode(device, ref) { await online(device.id); await database.delete(simCode).where(and(eq(simCode.ref, ref), eq(simCode.deviceId, device.id))); },
    async remoteUnlock(device, reason) {
      if (!reason.trim()) throw new DomainError("validation_failed");
      await online(device.id); await database.update(simDevice).set({ locked: false }).where(eq(simDevice.deviceId, device.id));
    },
    async setSwitch(device, on) { await online(device.id); await database.update(simDevice).set({ switchOn: on }).where(eq(simDevice.deviceId, device.id)); },
  };
}
