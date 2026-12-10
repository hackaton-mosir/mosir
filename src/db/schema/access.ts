import { PIN_LENGTH } from "@/src/contracts/access";
import { sql } from "drizzle-orm";
import { pgTable, uuid, text, integer, jsonb, boolean, uniqueIndex, index, check } from "drizzle-orm/pg-core";
import { facility } from "./core";
import { reservation, occurrence } from "./booking";
import { createdAt, instant } from "./columns";
export const device = pgTable("device", {
  id: uuid("id").primaryKey(), facilityId: uuid("facility_id").notNull().references(() => facility.id), name: text("name").notNull(), driver: text("driver").notNull(),
  config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}), online: boolean("online").notNull().default(true), batteryPct: integer("battery_pct"), lastSeenAt: instant("last_seen_at"), createdAt: createdAt(),
}, (t) => [uniqueIndex("device_facility_name").on(t.facilityId, t.name), check("device_battery_range", sql`${t.batteryPct} BETWEEN 0 AND 100`)]);
export const accessPoint = pgTable("access_point", {
  id: uuid("id").primaryKey(), facilityId: uuid("facility_id").notNull().references(() => facility.id), name: text("name").notNull(), deviceId: uuid("device_id").notNull().references(() => device.id),
  position: integer("position").notNull(), createdAt: createdAt(),
}, (t) => [uniqueIndex("access_point_facility_name").on(t.facilityId, t.name)]);
export const accessGrant = pgTable("access_grant", {
  id: uuid("id").primaryKey(), reservationId: uuid("reservation_id").references(() => reservation.id), facilityId: uuid("facility_id").notNull().references(() => facility.id), pathName: text("path_name").notNull(),
  kind: text("kind", { enum: ["reservation", "service"] }).notNull().default("reservation"),
  status: text("status", { enum: ["pending", "active", "revoked", "expired"] }).notNull(), keyVersion: integer("key_version").notNull().default(1), pinVersion: integer("pin_version").notNull().default(1), pinLength: integer("pin_length").notNull().default(PIN_LENGTH.default), pinLookup: text("pin_lookup").notNull(), createdAt: createdAt(),
}, (t) => [check("grant_pin_length_range", sql`${t.pinLength} BETWEEN ${sql.raw(String(PIN_LENGTH.min))} AND ${sql.raw(String(PIN_LENGTH.max))}`), index("grant_reservation").on(t.reservationId), check("grant_kind_reservation_check", sql`(${t.kind} = 'reservation' AND ${t.reservationId} IS NOT NULL) OR (${t.kind} = 'service' AND ${t.reservationId} IS NULL)`), check("grant_status_check", sql`${t.status} IN ('pending','active','revoked','expired')`), check("grant_version_positive", sql`${t.keyVersion} > 0 AND ${t.pinVersion} > 0`)]);
export const credentialAssignment = pgTable("credential_assignment", {
  id: uuid("id").primaryKey(), grantId: uuid("grant_id").notNull().references(() => accessGrant.id), occurrenceId: uuid("occurrence_id").references(() => occurrence.id),
  accessPointId: uuid("access_point_id").notNull().references(() => accessPoint.id), deviceId: uuid("device_id").notNull().references(() => device.id),
  windowStart: instant("window_start").notNull(), windowEnd: instant("window_end").notNull(), pinLookup: text("pin_lookup").notNull(),
  status: text("status", { enum: ["to_install", "installed", "to_remove", "removed"] }).notNull().default("to_install"), deviceCodeRef: text("device_code_ref"), createdAt: createdAt(),
}, (t) => [uniqueIndex("assignment_grant_occurrence_point").on(t.grantId, t.occurrenceId, t.accessPointId), uniqueIndex("assignment_service_grant").on(t.grantId).where(sql`${t.occurrenceId} IS NULL`), check("assignment_status_check", sql`${t.status} IN ('to_install','installed','to_remove','removed')`)]);
