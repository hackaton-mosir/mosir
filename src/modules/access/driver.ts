import type { Instant } from "@/src/core/time";
export type DeviceRef = { id: string; config?: Record<string, unknown> };
export class DeviceOfflineError extends Error { constructor() { super("Device offline"); } }
export class CapacityExceededError extends Error { constructor() { super("Device code capacity exceeded"); } }
export interface DeviceDriver {
  id: "sim";
  capabilities: { timedCodes: true; maxCodes: number; switch?: boolean; intercom?: boolean };
  installCode(device: DeviceRef, code: { pin: string; from: Instant; to: Instant; ref?: string }): Promise<{ ref: string }>;
  removeCode(device: DeviceRef, ref: string): Promise<void>;
  remoteUnlock(device: DeviceRef, reason: string): Promise<void>;
  setSwitch(device: DeviceRef, on: boolean): Promise<void>;
}
