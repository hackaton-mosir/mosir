import { pgTable, text, integer } from "drizzle-orm/pg-core";
import { instant } from "./columns";

/** Only opaque e-mail/IP hashes; windows use wall time, independent of the demo clock. */
export const recoveryLimit = pgTable("recovery_limit", {
  key: text("key").primaryKey(), count: integer("count").notNull(), expiresAt: instant("expires_at").notNull(),
});
