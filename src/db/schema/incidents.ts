import { sql } from "drizzle-orm";
import { check, customType, index, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { occurrence } from "./booking";
import { facility } from "./core";
import { instant } from "./columns";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });
export const incidentCheckIn = pgTable("incident_check_in", {
  occurrenceId: uuid("occurrence_id").primaryKey().references(() => occurrence.id),
  checkedInAt: instant("checked_in_at").notNull(),
});
export const damageReport = pgTable("damage_report", {
  id: uuid("id").primaryKey(),
  facilityId: uuid("facility_id").notNull().references(() => facility.id),
  occurrenceId: uuid("occurrence_id").notNull().references(() => occurrence.id),
  previousOccurrenceId: uuid("previous_occurrence_id").references(() => occurrence.id),
  reportedAt: instant("reported_at").notNull(),
  description: text("description").notNull(),
  photo: bytea("photo").notNull(),
  photoType: text("photo_type").notNull(),
}, t => [index("damage_report_facility_date").on(t.facilityId, t.reportedAt),
  index("damage_report_occurrence").on(t.occurrenceId),
  check("damage_report_description_length", sql`length(${t.description}) BETWEEN 1 AND 1000`),
  check("damage_report_photo_size", sql`octet_length(${t.photo}) BETWEEN 1 AND 3145728`),
  check("damage_report_photo_type", sql`${t.photoType} IN ('image/jpeg','image/png','image/webp')`),
]);
