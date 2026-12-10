import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signWebhook, verifyWebhookSignature } from "./signature";

const secret = "test-gateway-secret";
const raw = '{"eventId":"e1","amount":12000,"label":"Zażółć"}';
const now = 1_800_000_000;
const header = signWebhook(secret, raw, now);

describe("mock webhook signature", () => {
  it("U-W1 accepts the correct signature, including UTF-8 bytes", () => {
    expect(header).toBe(`t=${now},v1=${createHmac("sha256", secret).update(`${now}.${raw}`).digest("hex")}`);
    expect(verifyWebhookSignature(secret, raw, header, now)).toBe(true);
  });
  it("U-W1 rejects changed body bytes, whitespace and wrong secret", () => {
    expect(verifyWebhookSignature(secret, raw.replace("12000", "12001"), header, now)).toBe(false);
    expect(verifyWebhookSignature(secret, `${raw}\n`, header, now)).toBe(false);
    expect(verifyWebhookSignature("wrong-test-secret", raw, header, now)).toBe(false);
  });
  it.each([-301, -300, 300, 301])("checks ±300s inclusively: offset %s", (offset) => {
    expect(verifyWebhookSignature(secret, raw, signWebhook(secret, raw, now + offset), now))
      .toBe(Math.abs(offset) <= 300);
  });
  it.each([
    null, "", `t=${now},v1=00`, `t=${now},v1=${"a".repeat(66)}`,
    `t=${now},v1=${"z".repeat(64)}`, header + ",v1=" + "a".repeat(64),
    header + `,t=${now}`, header + "\n", header.replace(`t=${now}`, `t=0${now}`),
    header.replace(`t=${now}`, "t=NaN"), header.replace(`t=${now}`, "t=-1"),
    header.replace(`t=${now}`, "t=9007199254740992"),
  ])("U-W1 rejects malformed headers without throwing: %s", (value) => {
    expect(verifyWebhookSignature(secret, raw, value, now)).toBe(false);
  });
  it("rejects timestamp tampering even within tolerance", () => {
    expect(verifyWebhookSignature(secret, raw, header.replace(`t=${now}`, `t=${now + 1}`), now)).toBe(false);
  });
  it("uses supplied wall time and rejects nonfinite time or empty secret", () => {
    expect(verifyWebhookSignature(secret, raw, header, now + 86400)).toBe(false);
    expect(verifyWebhookSignature(secret, raw, header, NaN)).toBe(false);
    expect(verifyWebhookSignature(secret, raw, header, Infinity)).toBe(false);
    expect(verifyWebhookSignature("", raw, header, now)).toBe(false);
  });
  it("signing rejects malformed timestamp or missing secret", () => {
    for (const timestamp of [-1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => signWebhook(secret, raw, timestamp)).toThrow(RangeError);
    }
    expect(() => signWebhook("", raw, now)).toThrow(RangeError);
  });
});
