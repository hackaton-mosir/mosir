import { wallNowMs } from "@/src/core/clock";
import type { DbExecutor } from "@/src/core/db";
import { getEnv } from "@/src/core/env";
import type { DeviceDriver } from "../driver";
import { sealLockCommand, type LockCommand } from "../domain/lock-channel";
import { receiveSimCommand } from "./sim-device";

/** The transport boundary carries only an authenticated, encrypted envelope. */
export function createSimDriver(database: DbExecutor): DeviceDriver {
  const send = (deviceId: string, command: LockCommand) => receiveSimCommand(database, deviceId,
    sealLockCommand(getEnv().LOCK_CHANNEL_SECRET, deviceId, command, wallNowMs()));
  return {
    id: "sim", capabilities: { timedCodes: true, maxCodes: 150, switch: true, intercom: true },
    async installCode(device, code) {
      const result = await send(device.id, { type: "installCode", ...code, from: code.from.toISOString(), to: code.to.toISOString() });
      if (!result) throw new Error("Brak potwierdzenia instalacji kodu");
      return result;
    },
    async removeCode(device, ref) { await send(device.id, { type: "removeCode", ref }); },
    async remoteUnlock(device, reason) { await send(device.id, { type: "remoteUnlock", reason }); },
    async setSwitch(device, on) { await send(device.id, { type: "setSwitch", on }); },
  };
}
