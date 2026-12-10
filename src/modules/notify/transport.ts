import { Resend } from "resend";
import type { DbExecutor } from "@/src/core/db";
import { getEnv, type Env } from "@/src/core/env";
import { newId } from "@/src/core/ids";
import { logger } from "@/src/core/logger";
import { devMailbox } from "@/src/db/schema/notify";
import { textToHtml } from "./html";

export type MailMessage = {
  to: string; subject: string; body: string; sentAt: Date;
  /** Rendered HTML; transports that send HTML derive it from `body` when absent. */
  html?: string;
  /** Stable across retries of the same logical mail; the provider drops duplicates. */
  idempotencyKey?: string;
  /** Short ASCII label for provider analytics, e.g. `ticket`, `dsl`. */
  category?: string;
};
export interface MailTransport {
  send(database: DbExecutor, message: MailMessage): Promise<void>;
}
/** Demo inbox is the only adapter allowed to persist a rendered ticket/PIN. */
export class DevInboxTransport implements MailTransport {
  async send(database: DbExecutor, message: MailMessage): Promise<void> {
    if (getEnv().DEV_MODULES !== "1") throw new Error("Dev inbox transport is disabled");
    const { to, subject, body, sentAt } = message;
    await database.insert(devMailbox).values({ id: newId(), to, subject, body, sentAt });
  }
}

/** The slice of the Resend SDK we use; injectable for tests. */
export type ResendEmails = Pick<Resend["emails"], "send">;
export type ResendOptions = { apiKey?: string; from: string; replyTo?: string; emails?: ResendEmails };

/**
 * Real e-mail through the Resend web API. Errors throw, so the `notify.send` job (or the DSL rule step)
 * retries; the idempotency key keeps a retry after a lost response from sending twice.
 */
export class ResendTransport implements MailTransport {
  private readonly emails: ResendEmails;
  constructor(private readonly options: ResendOptions) {
    if (!options.emails && !options.apiKey) throw new Error("ResendTransport needs RESEND_API_KEY");
    this.emails = options.emails ?? new Resend(options.apiKey).emails;
  }
  async send(_database: DbExecutor, message: MailMessage): Promise<void> {
    const category = message.category?.replace(/[^A-Za-z0-9_-]/g, "_");
    const { data, error } = await this.emails.send({
      from: this.options.from, to: [message.to], subject: message.subject, text: message.body,
      html: message.html ?? textToHtml(message.body, message.subject),
      ...(this.options.replyTo ? { replyTo: this.options.replyTo } : {}),
      ...(category ? { tags: [{ name: "category", value: category }] } : {}),
    }, message.idempotencyKey ? { idempotencyKey: message.idempotencyKey.slice(0, 256) } : undefined);
    // Never log the recipient or body: they may carry a PIN or a manage link.
    if (error) throw new Error(`Resend odrzucił wiadomość: ${error.name}: ${error.message}`);
    logger.info("mail.sent", { provider: "resend", id: data?.id, category });
  }
}

/** Sends through every transport in order, e.g. the dev inbox for the demo plus Resend for real delivery. */
export class FanOutTransport implements MailTransport {
  constructor(private readonly transports: MailTransport[]) {}
  async send(database: DbExecutor, message: MailMessage): Promise<void> {
    for (const transport of this.transports) await transport.send(database, message);
  }
}

/** With `RESEND_API_KEY` mail goes out through Resend (and, in dev, also to the inbox at /dev/poczta). */
export function mailTransportFromEnv(env: Env = getEnv()): MailTransport {
  if (!env.RESEND_API_KEY) return new DevInboxTransport();
  const resend = new ResendTransport({ apiKey: env.RESEND_API_KEY, from: env.MAIL_FROM, replyTo: env.MAIL_REPLY_TO });
  return env.DEV_MODULES === "1" ? new FanOutTransport([new DevInboxTransport(), resend]) : resend;
}
