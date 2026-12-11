import { sql } from "drizzle-orm";
import { pgTable, uuid, text, integer, bigint, bigserial, jsonb, doublePrecision, uniqueIndex, index, check } from "drizzle-orm/pg-core";
import { createdAt, instant } from "./columns";

export const engineClock = pgTable("engine_clock", {
  id: integer("id").primaryKey().default(1), offsetMs: bigint("offset_ms", { mode: "number" }).notNull().default(0), createdAt: createdAt(),
}, (t) => [check("engine_clock_singleton", sql`${t.id} = 1`)]);
export const job = pgTable("job", {
  id: uuid("id").primaryKey(), type: text("type").notNull(), payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  runAt: instant("run_at").notNull(), status: text("status", { enum: ["pending", "done", "failed", "cancelled"] }).notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0), lastError: text("last_error"), retryAfter: instant("retry_after"), dedupeKey: text("dedupe_key"),
  correlationId: text("correlation_id"), causationId: text("causation_id"), createdAt: createdAt(),
}, (t) => [uniqueIndex("job_pending_dedupe").on(t.dedupeKey).where(sql`${t.status} = 'pending'`), index("job_status_run_at").on(t.status, t.runAt),
  check("job_status_check", sql`${t.status} IN ('pending','done','failed','cancelled')`), check("job_attempts_check", sql`${t.attempts} >= 0`)]);
export const school = pgTable("school", {
  id: uuid("id").primaryKey(), name: text("name").notNull(), slug: text("slug").notNull().unique(), address: text("address").notNull(), createdAt: createdAt(),
});
export const staffUser = pgTable("staff_user", {
  id: uuid("id").primaryKey(), email: text("email").notNull().unique(), name: text("name").notNull(),
  role: text("role", { enum: ["operator", "school_admin"] }).notNull(), schoolId: uuid("school_id").references(() => school.id), createdAt: createdAt(),
  passwordHash: text("password_hash"), sessionVersion: integer("session_version").notNull().default(1),
  disabledAt: instant("disabled_at"), failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: instant("locked_until"), lastLoginAt: instant("last_login_at"),
}, (t) => [check("staff_role_check", sql`${t.role} IN ('operator','school_admin')`),
  check("staff_operator_school_check", sql`${t.role} <> 'operator' OR ${t.schoolId} IS NULL`)]);
export const facility = pgTable("facility", {
  id: uuid("id").primaryKey(), schoolId: uuid("school_id").notNull().references(() => school.id), slug: text("slug").notNull().unique(), name: text("name").notNull(),
  type: text("type", { enum: ["orlik", "sala", "basen"] }).notNull(), address: text("address").notNull(), lat: doublePrecision("lat"), lng: doublePrecision("lng"),
  disabledAt: instant("disabled_at"),
  timezone: text("timezone").notNull().default("Europe/Warsaw"), description: text("description").notNull().default(""), photoPath: text("photo_path"),
  amenities: text("amenities").array().notNull().default(sql`'{}'::text[]`), currentPlanVersionId: uuid("current_plan_version_id"), createdAt: createdAt(),
}, (t) => [check("facility_type_check", sql`${t.type} IN ('orlik','sala','basen')`)]);
export const resource = pgTable("resource", {
  id: uuid("id").primaryKey(), facilityId: uuid("facility_id").notNull().references(() => facility.id), name: text("name").notNull(), capacityLabel: text("capacity_label"), createdAt: createdAt(),
}, (t) => [uniqueIndex("resource_facility_name").on(t.facilityId, t.name)]);
export const eventLog = pgTable("event_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(), type: text("type").notNull(), payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  facilityId: uuid("facility_id").references(() => facility.id), subjectId: uuid("subject_id"), occurredAt: instant("occurred_at").notNull(), recordedAt: instant("recorded_at").notNull().defaultNow(),
  correlationId: text("correlation_id").notNull(), causationId: text("causation_id"), actor: jsonb("actor").$type<{ kind: string; id?: string }>(), createdAt: createdAt(),
}, (t) => [index("event_facility_time").on(t.facilityId, t.occurredAt), index("event_subject_type_time").on(t.subjectId, t.type, t.occurredAt)]);
