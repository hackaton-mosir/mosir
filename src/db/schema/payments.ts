import { sql } from "drizzle-orm";
import { pgTable, uuid, text, integer, uniqueIndex, check } from "drizzle-orm/pg-core";
import { reservation } from "./booking";
import { createdAt, instant } from "./columns";
export const payment = pgTable("payment", {
  id: uuid("id").primaryKey(), reservationId: uuid("reservation_id").notNull().references(() => reservation.id), provider: text("provider").notNull(), externalId: text("external_id"),
  amount: integer("amount").notNull(), status: text("status", { enum: ["pending", "paid", "failed", "expired", "refunded", "partially_refunded"] }).notNull().default("pending"),
  paidAt: instant("paid_at"), expiresAt: instant("expires_at").notNull(), createdAt: createdAt(),
}, (t) => [uniqueIndex("payment_provider_external").on(t.provider, t.externalId), uniqueIndex("payment_one_paid").on(t.reservationId).where(sql`${t.status} = 'paid'`),
  check("payment_status_check", sql`${t.status} IN ('pending','paid','failed','expired','refunded','partially_refunded')`), check("payment_amount_positive", sql`${t.amount} > 0`)]);
export const refund = pgTable("refund", {
  id: uuid("id").primaryKey(), paymentId: uuid("payment_id").notNull().references(() => payment.id), occurrenceIds: uuid("occurrence_ids").array().notNull(), amount: integer("amount").notNull(),
  reason: text("reason").notNull(), status: text("status", { enum: ["pending", "succeeded", "failed"] }).notNull().default("pending"), createdAt: createdAt(),
}, (t) => [check("refund_amount_positive", sql`${t.amount} > 0`), check("refund_status_check", sql`${t.status} IN ('pending','succeeded','failed')`)]);
export const mockGatewaySession = pgTable("mock_gateway_session", {
  id: uuid("id").primaryKey(), amount: integer("amount").notNull(), returnUrl: text("return_url").notNull(), webhookUrl: text("webhook_url").notNull(), expiresAt: instant("expires_at").notNull(),
  status: text("status", { enum: ["pending", "paid", "failed", "expired", "cancelled", "refunded"] }).notNull().default("pending"), externalId: text("external_id").notNull().unique(), createdAt: createdAt(),
}, (t) => [check("gateway_amount_positive", sql`${t.amount} > 0`), check("gateway_status_check", sql`${t.status} IN ('pending','paid','failed','expired','cancelled','refunded')`)]);
