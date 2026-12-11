import { pgTable, text, integer } from "drizzle-orm/pg-core";
import { instant } from "./columns";

/** Only opaque e-mail/IP hashes. Resident windows use wall time; staff-reset windows use ctx.now. Each flow owns its key namespace. */
export const recoveryLimit = pgTable("recovery_limit", {
  key: text("key").primaryKey(), count: integer("count").notNull(), expiresAt: instant("expires_at").notNull(),
});
