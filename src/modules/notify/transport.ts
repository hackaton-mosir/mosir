import type { DbExecutor } from "@/src/core/db";
import { getEnv } from "@/src/core/env";
import { newId } from "@/src/core/ids";
import { devMailbox } from "@/src/db/schema/notify";

export type MailMessage = { to: string; subject: string; body: string; sentAt: Date };
export interface MailTransport {
  send(database: DbExecutor, message: MailMessage): Promise<void>;
}
/** Demo inbox is the only adapter allowed to persist a rendered ticket/PIN. */
export class DevInboxTransport implements MailTransport {
  async send(database: DbExecutor, message: MailMessage): Promise<void> {
    if (getEnv().DEV_MODULES !== "1") throw new Error("Dev inbox transport is disabled");
    await database.insert(devMailbox).values({ id: newId(), ...message });
  }
}
