import { sql } from "drizzle-orm";
import { pgTable, uuid, text, uniqueIndex, check } from "drizzle-orm/pg-core";
import { facility } from "./core";
import { device } from "./access";
import { createdAt, instant } from "./columns";
export const alert = pgTable("alert", {
  id: uuid("id").primaryKey(), facilityId: uuid("facility_id").notNull().references(() => facility.id), deviceId: uuid("device_id").notNull().references(() => device.id), type: text("type").notNull(), severity: text("severity").notNull(),
  status: text("status", { enum: ["open", "acknowledged", "resolved"] }).notNull().default("open"), openedAt: instant("opened_at").notNull(), resolvedAt: instant("resolved_at"), createdAt: createdAt(),
}, (t) => [uniqueIndex("alert_unresolved_device_type").on(t.deviceId, t.type).where(sql`${t.status} <> 'resolved'`), check("alert_status_check", sql`${t.status} IN ('open','acknowledged','resolved')`)]);
export const serviceTask = pgTable("service_task", {
  id: uuid("id").primaryKey(), alertId: uuid("alert_id").references(() => alert.id), facilityId: uuid("facility_id").notNull().references(() => facility.id), description: text("description").notNull(), bring: text("bring").array().notNull().default(sql`'{}'::text[]`),
  assignedTo: uuid("assigned_to"), completionNote: text("completion_note"), cancellationReason: text("cancellation_reason"),
  status: text("status", { enum: ["open", "in_progress", "done", "cancelled"] }).notNull().default("open"), createdAt: createdAt(),
}, (t) => [check("service_task_status_check", sql`${t.status} IN ('open','in_progress','done','cancelled')`)]);
