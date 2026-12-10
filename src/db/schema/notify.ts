import { pgTable, uuid, text } from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns";
export const devMailbox = pgTable("dev_mailbox", {
  id: uuid("id").primaryKey(), to: text("to").notNull(), subject: text("subject").notNull(), body: text("body").notNull(), sentAt: instant("sent_at").notNull(), createdAt: createdAt(),
});
