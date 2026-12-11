import { describe, expect, it } from "vitest";
import { LOCK_COMMAND_MAX_AGE_MS, LockChannelError, openLockCommand, sealLockCommand, type LockCommand } from "./lock-channel";

const secret = "test-master-lock-channel-secret-32-characters";
const device = "brama-orlik";
const now = Date.parse("2026-12-11T08:00:00Z");
const commands: LockCommand[] = [
  { type: "installCode", pin: "482903", from: "2026-12-11T18:00:00Z", to: "2026-12-11T19:00:00Z", ref: "kod-1" },
  { type: "removeCode", ref: "kod-1" },
  { type: "remoteUnlock", reason: "Interwencja dyspozytora" },
  { type: "setSwitch", on: true },
];
const seal = () => sealLockCommand(secret, device, commands[0], now);
const flip = (hex: string) => (hex[0] === "0" ? "1" : "0") + hex.slice(1);

describe("szyfrowany kanał komend urządzeń", () => {
  it.each(commands)("roundtrip $type", command => {
    const envelope = sealLockCommand(secret, device, command, now);
    expect(openLockCommand(secret, device, envelope, now, new Set())).toEqual(command);
    expect(envelope.ciphertext).not.toContain(Buffer.from("482903").toString("hex"));
  });
  it("uses fresh random IVs and nonces for identical commands", () => {
    const first = seal(); const second = seal();
    expect(first.iv).not.toBe(second.iv);
    expect(first.nonce).not.toBe(second.nonce);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });
  it.each(["ciphertext", "mac", "iv", "nonce"] as const)("rejects tampered %s", field => {
    const envelope = seal();
    envelope[field] = flip(envelope[field]);
    expect(() => openLockCommand(secret, device, envelope, now, new Set())).toThrow(LockChannelError);
  });
  it("authenticates timestamp and protocol version", () => {
    const envelope = seal();
    expect(() => openLockCommand(secret, device, { ...envelope, issuedAt: now + 1 }, now, new Set())).toThrow(LockChannelError);
    expect(() => openLockCommand(secret, device, { ...envelope, version: 2 } as never, now, new Set())).toThrow(LockChannelError);
  });
  it("rejects wrong device and an envelope relabelled for another device key", () => {
    const envelope = seal();
    expect(() => openLockCommand(secret, "szatnia", envelope, now, new Set())).toThrow(LockChannelError);
    expect(() => openLockCommand(secret, "szatnia", { ...envelope, deviceId: "szatnia" }, now, new Set())).toThrow(LockChannelError);
    expect(() => openLockCommand("another-master-lock-secret-32-characters", device, envelope, now, new Set())).toThrow(LockChannelError);
  });
  it("rejects replay after the receiver remembers an accepted nonce", () => {
    const seen = new Set<string>(); const envelope = seal();
    expect(openLockCommand(secret, device, envelope, now, seen)).toEqual(commands[0]);
    seen.add(envelope.nonce);
    expect(() => openLockCommand(secret, device, envelope, now, seen)).toThrow(LockChannelError);
    expect(openLockCommand(secret, device, seal(), now, seen)).toEqual(commands[0]);
  });
  it("rejects expired commands and timestamps too far in the future", () => {
    const envelope = seal();
    expect(openLockCommand(secret, device, envelope, now + LOCK_COMMAND_MAX_AGE_MS, new Set())).toEqual(commands[0]);
    expect(() => openLockCommand(secret, device, envelope, now + LOCK_COMMAND_MAX_AGE_MS + 1, new Set())).toThrow(LockChannelError);
    expect(() => openLockCommand(secret, device, envelope, now - 5_001, new Set())).toThrow(LockChannelError);
  });
  it("rejects malformed envelopes without leaking crypto errors", () => {
    for (const change of [{ mac: "00" }, { iv: "no" }, { nonce: "" }, { ciphertext: "ff0" }, { issuedAt: NaN }]) {
      expect(() => openLockCommand(secret, device, { ...seal(), ...change }, now, new Set())).toThrow(LockChannelError);
    }
  });
  it("rejects authenticated payloads with invalid command shapes", () => {
    const envelope = sealLockCommand(secret, device, { type: "setSwitch", on: "yes" } as never, now);
    expect(() => openLockCommand(secret, device, envelope, now, new Set())).toThrow(LockChannelError);
  });
});
