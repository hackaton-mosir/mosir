import { sql } from "drizzle-orm";
import { pgTable, uuid, text, uniqueIndex, check } from "drizzle-orm/pg-core";
import { facility, staffUser } from "./core";
import { createdAt, instant } from "./columns";

/**
 * Keys and tokens a facility plan reads as `secrets.<name>` (outgoing webhooks). Only ciphertext is
 * stored (AES-256-GCM, bound to facility and name); `hint` is at most the last 4 characters of a long value.
 */
export const facilitySecret = pgTable("facility_secret", {
  id: uuid("id").primaryKey(), facilityId: uuid("facility_id").notNull().references(() => facility.id), name: text("name").notNull(),
  ciphertext: text("ciphertext").notNull(), keyId: text("key_id").notNull(), hint: text("hint"),
  updatedBy: uuid("updated_by").references(() => staffUser.id), createdAt: createdAt(), updatedAt: instant("updated_at").notNull(),
}, (t) => [uniqueIndex("facility_secret_name").on(t.facilityId, t.name),
  check("facility_secret_name_check", sql`${t.name} ~ '^[a-z][a-z0-9_]{0,63}$'`)]);
