import { sql } from "drizzle-orm";
import { pgTable, uuid, text, integer, jsonb, uniqueIndex, check } from "drizzle-orm/pg-core";
import { facility, staffUser } from "./core";
import { createdAt, instant } from "./columns";
export const planVersion = pgTable("plan_version", {
  id: uuid("id").primaryKey(), facilityId: uuid("facility_id").notNull().references(() => facility.id), number: integer("number").notNull(), yaml: text("yaml").notNull(),
  compiled: jsonb("compiled").$type<Record<string, unknown>>().notNull(), status: text("status", { enum: ["draft", "published", "archived"] }).notNull().default("draft"),
  createdBy: uuid("created_by").references(() => staffUser.id), publishedAt: instant("published_at"), createdAt: createdAt(),
}, (t) => [uniqueIndex("plan_facility_number").on(t.facilityId, t.number), uniqueIndex("plan_one_published").on(t.facilityId).where(sql`${t.status} = 'published'`),
  check("plan_status_check", sql`${t.status} IN ('draft','published','archived')`), check("plan_number_positive", sql`${t.number} > 0`)]);
