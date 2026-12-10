import { sql } from "drizzle-orm";
import { pgTable, uuid, text, integer, jsonb, index, check, type AnyPgColumn } from "drizzle-orm/pg-core";
import { facility, resource } from "./core";
import { planVersion } from "./plans";
import { createdAt, instant } from "./columns";
export const reservation = pgTable("reservation", {
  id: uuid("id").primaryKey(), facilityId: uuid("facility_id").notNull().references(() => facility.id), resourceId: uuid("resource_id").notNull().references(() => resource.id),
  planVersionId: uuid("plan_version_id").notNull().references(() => planVersion.id), type: text("type", { enum: ["single", "recurring"] }).notNull(), recurrence: jsonb("recurrence").$type<Record<string, unknown>>(),
  status: text("status", { enum: ["held", "confirmed", "expired", "cancelled", "completed"] }).notNull(), email: text("email"), emailHash: text("email_hash").notNull(),
  priceAmount: integer("price_amount").notNull(), pricingVersion: text("pricing_version").notNull(), holdExpiresAt: instant("hold_expires_at"),
  manageTokenVersion: integer("manage_token_version").notNull().default(1),
  manageTokenHash: text("manage_token_hash").notNull().unique(), manageTokenExpiresAt: instant("manage_token_expires_at").notNull(), idempotencyKey: text("idempotency_key").notNull().unique(),
  confirmedAt: instant("confirmed_at"), cancelledAt: instant("cancelled_at"), cancelReason: text("cancel_reason"), createdAt: createdAt(),
}, (t) => [index("reservation_email_status").on(t.emailHash, t.status), check("reservation_type_check", sql`${t.type} IN ('single','recurring')`),
  check("reservation_status_check", sql`${t.status} IN ('held','confirmed','expired','cancelled','completed')`), check("reservation_amount_check", sql`${t.priceAmount} >= 0`)]);
export const occurrence = pgTable("occurrence", {
  id: uuid("id").primaryKey(), reservationId: uuid("reservation_id").notNull().references(() => reservation.id), startsAt: instant("starts_at").notNull(), endsAt: instant("ends_at").notNull(),
  slotsCount: integer("slots_count").notNull(), priceAmount: integer("price_amount").notNull(), status: text("status", { enum: ["active", "completed", "cancelled", "conflicted", "rebooked", "refunded"] }).notNull(),
  replacedById: uuid("replaced_by_id").references((): AnyPgColumn => occurrence.id), createdAt: createdAt(),
}, (t) => [index("occurrence_reservation").on(t.reservationId), index("occurrence_starts").on(t.startsAt),
  check("occurrence_status_check", sql`${t.status} IN ('active','completed','cancelled','conflicted','rebooked','refunded')`), check("occurrence_slots_positive", sql`${t.slotsCount} > 0`), check("occurrence_amount_check", sql`${t.priceAmount} >= 0`)]);
