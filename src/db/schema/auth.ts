import { sql } from "drizzle-orm";
import { check, customType, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { staffUser } from "./core";
import { createdAt, instant } from "./columns";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
export const staffToken = pgTable("staff_token", {
  id: uuid("id").primaryKey(),
  staffUserId: uuid("staff_user_id").notNull().references(() => staffUser.id),
  purpose: text("purpose", { enum: ["invite", "reset"] }).notNull(),
  tokenHash: bytea("token_hash").notNull().unique(),
  expiresAt: instant("expires_at").notNull(), usedAt: instant("used_at"),
  createdBy: uuid("created_by").references(() => staffUser.id), createdAt: createdAt(),
}, (t) => [index("staff_token_user").on(t.staffUserId),
  check("staff_token_purpose_check", sql`${t.purpose} IN ('invite','reset')`)]);
