import { sql } from "drizzle-orm";
import { pgTable, uuid, text, boolean, integer, check } from "drizzle-orm/pg-core";
import { device } from "./access";
import { createdAt, instant } from "./columns";
export const simDevice = pgTable("sim_device", {
  deviceId: uuid("device_id").primaryKey().references(() => device.id), locked: boolean("locked").notNull().default(true), online: boolean("online").notNull().default(true), batteryPct: integer("battery_pct").notNull().default(100),
  passageUntil: instant("passage_until"), keypadLockedUntil: instant("keypad_locked_until"), switchOn: boolean("switch_on").notNull().default(false), createdAt: createdAt(),
}, (t) => [check("sim_battery_range", sql`${t.batteryPct} BETWEEN 0 AND 100`)]);
export const simCode = pgTable("sim_code", {
  // Keep the legacy SQL column name; simulated hardware only stores a keyed lookup.
  id: uuid("id").primaryKey(), deviceId: uuid("device_id").notNull().references(() => device.id), pinLookup: text("pin").notNull(), validFrom: instant("valid_from").notNull(), validTo: instant("valid_to").notNull(), ref: text("ref").notNull().unique(), createdAt: createdAt(),
});
