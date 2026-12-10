import { pgTable, uuid, text, integer, jsonb, uniqueIndex, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { facility, staffUser } from "./core";
import { createdAt } from "./columns";
export const settingValue = pgTable("setting_value", {
  id: uuid("id").primaryKey(), facilityId: uuid("facility_id").notNull().references(() => facility.id), key: text("key").notNull(), version: integer("version").notNull(),
  value: jsonb("value").$type<unknown>().notNull(), createdBy: uuid("created_by").references(() => staffUser.id), createdAt: createdAt(),
}, (t) => [uniqueIndex("setting_facility_key_version").on(t.facilityId, t.key, t.version), check("setting_version_positive", sql`${t.version} > 0`)]);
