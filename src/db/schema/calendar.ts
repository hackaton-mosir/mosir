import { sql } from "drizzle-orm";
import { pgTable, uuid, text, smallint, boolean, index, check } from "drizzle-orm/pg-core";
import { facility, resource } from "./core";
import { createdAt, instant } from "./columns";
export const calendarEntry = pgTable("calendar_entry", {
  id: uuid("id").primaryKey(), resourceId: uuid("resource_id").notNull().references(() => resource.id), facilityId: uuid("facility_id").notNull().references(() => facility.id),
  startsAt: instant("starts_at").notNull(), endsAt: instant("ends_at").notNull(), layer: smallint("layer").notNull(),
  kind: text("kind", { enum: ["school", "maintenance", "booking"] }).notNull(), sourceKey: text("source_key").notNull(), publicNote: text("public_note"),
  expiresAt: instant("expires_at"), active: boolean("active").notNull().default(true), createdAt: createdAt(),
}, (t) => [index("cal_resource_time").on(t.resourceId, t.startsAt), check("cal_layer_check", sql`${t.layer} IN (0,1)`), check("cal_kind_check", sql`${t.kind} IN ('school','maintenance','booking')`)]);
