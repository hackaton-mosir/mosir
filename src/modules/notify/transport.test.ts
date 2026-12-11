import { describe, expect, it, vi } from "vitest";
import { parseEnv } from "@/src/core/env";
import type { DbExecutor } from "@/src/core/db";
import { DevInboxTransport, FanOutTransport, mailTransportFromEnv, ResendTransport, type MailTransport, type ResendEmails } from "./transport";

const db = {} as DbExecutor;
const message = { to: "jan@example.org", subject: "Twój bilet · ABC123", body: "PIN: 1234\nZarządzaj: https://app.test/r/tok", sentAt: new Date(0) };
const fakeEmails = (result: Awaited<ReturnType<ResendEmails["send"]>>) => ({ send: vi.fn(async () => result) }) as unknown as ResendEmails & { send: ReturnType<typeof vi.fn> };
const ok = { data: { id: "email_1" }, error: null, headers: null } as Awaited<ReturnType<ResendEmails["send"]>>;

describe("ResendTransport", () => {
  it("sends text and an HTML version through the Resend SDK with the idempotency key", async () => {
    const emails = fakeEmails(ok);
    await new ResendTransport({ from: "Sport <a@b.pl>", replyTo: "biuro@b.pl", emails })
      .send(db, { ...message, idempotencyKey: "mail:ticket:r1", category: "ticket" });
    const [payload, options] = emails.send.mock.calls[0];
    expect(payload).toMatchObject({ from: "Sport <a@b.pl>", to: ["jan@example.org"], subject: "Twój bilet · ABC123", text: message.body,
      replyTo: "biuro@b.pl", tags: [{ name: "category", value: "ticket" }] });
    expect(payload.html).toContain('<a href="https://app.test/r/tok"');
    expect(payload.html).toContain("PIN: 1234<br>");
    expect(options).toEqual({ idempotencyKey: "mail:ticket:r1" });
  });

  it("prefers explicit HTML and sanitises tag values", async () => {
    const emails = fakeEmails(ok);
    await new ResendTransport({ from: "a@b.pl", emails }).send(db, { ...message, html: "<p>x</p>", category: "dsl customer" });
    expect(emails.send.mock.calls[0][0]).toMatchObject({ html: "<p>x</p>", tags: [{ name: "category", value: "dsl_customer" }] });
    expect(emails.send.mock.calls[0][1]).toBeUndefined();
  });

  it("throws on an API error so the job retries, without leaking the recipient", async () => {
    const emails = fakeEmails({ data: null, error: { name: "validation_error", message: "Invalid from", statusCode: 422 }, headers: null } as never);
    const failure = new ResendTransport({ from: "a@b.pl", emails }).send(db, message);
    await expect(failure).rejects.toThrow("validation_error: Invalid from");
    await expect(failure).rejects.not.toThrow("jan@example.org");
  });

  it("refuses to start without an API key", () => {
    expect(() => new ResendTransport({ from: "a@b.pl" })).toThrow("RESEND_API_KEY");
  });
});

describe("mailTransportFromEnv", () => {
  const env = (extra: Record<string, string>) => parseEnv({ DEV_MODULES: "1", ...extra });
  it("keeps the dev inbox without a key (also for an empty key)", () => {
    expect(mailTransportFromEnv(env({}))).toBeInstanceOf(DevInboxTransport);
    expect(mailTransportFromEnv(env({ RESEND_API_KEY: " " }))).toBeInstanceOf(DevInboxTransport);
  });
  it("uses Resend with a key; in dev mode mail also lands in the inbox", () => {
    expect(mailTransportFromEnv(env({ RESEND_API_KEY: "re_test" }))).toBeInstanceOf(FanOutTransport);
    expect(mailTransportFromEnv(env({ RESEND_API_KEY: "re_test", DEV_MODULES: "0", DATABASE_URL: "postgres://x@y/z", APP_URL: "https://a.pl",
      SESSION_SECRET: "s".repeat(32), LOCK_CHANNEL_SECRET: "s".repeat(32), PIN_SECRET_V1: "s".repeat(32), PIN_LOOKUP_SECRET: "s".repeat(32), TOKEN_PEPPER: "s".repeat(32), MOCK_GATEWAY_SECRET: "s".repeat(32) })))
      .toBeInstanceOf(ResendTransport);
  });
  it("defaults the sender to Resend's test address", () => {
    expect(env({}).MAIL_FROM).toContain("onboarding@resend.dev");
  });
});

it("FanOutTransport sends through every transport in order", async () => {
  const order: string[] = [];
  const make = (name: string): MailTransport => ({ send: async () => { order.push(name); } });
  await new FanOutTransport([make("inbox"), make("resend")]).send(db, message);
  expect(order).toEqual(["inbox", "resend"]);
});
