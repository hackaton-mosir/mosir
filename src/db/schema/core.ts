import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, oneOf, tstz } from "./_columns";

// Właściciel: src/core. Zegar biznesowy, zadania, dziennik zdarzeń, szkoły i obiekty.

export const JOB_STATUSES = ["pending", "done", "failed", "cancelled"] as const;
export const STAFF_ROLES = ["operator", "school_admin"] as const;
export const FACILITY_TYPES = ["orlik", "sala", "basen"] as const;

/** Jeden wiersz (id = 1): przesunięcie zegara biznesowego względem systemowego. */
export const engineClock = pgTable(
  "engine_clock",
  {
    id: smallint("id").primaryKey().default(1),
    offsetMs: bigint("offset_ms", { mode: "number" }).notNull().default(0),
  },
  (t) => [check("engine_clock_single_row", sql`${t.id} = 1`)],
);

export const job = pgTable(
  "job",
  {
    id: uuid("id").primaryKey(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    /** Czas biznesowy. */
    runAt: tstz("run_at").notNull(),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    /** Czas ścienny: ponowienia nie przyspieszają przy przewijaniu zegara. */
    retryAfter: tstz("retry_after"),
    dedupeKey: text("dedupe_key"),
    createdAt: createdAt(),
    finishedAt: tstz("finished_at"),
  },
  (t) => [
    check("job_status", oneOf(t.status, JOB_STATUSES)),
    uniqueIndex("job_dedupe_pending").on(t.dedupeKey).where(sql`${t.status} = 'pending'`),
    index("job_status_run_at").on(t.status, t.runAt),
  ],
);

export const eventLog = pgTable(
  "event_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    type: text("type").notNull(),
    payload: jsonb("payload").notNull(),
    facilityId: uuid("facility_id"),
    subjectId: uuid("subject_id"),
    /** Czas biznesowy (ctx.now). */
    occurredAt: tstz("occurred_at").notNull(),
    /** Czas ścienny zapisu. Feed dyspozytora czyta z zakładką 30 s po tej kolumnie. */
    recordedAt: tstz("recorded_at").notNull().defaultNow(),
    correlationId: text("correlation_id").notNull(),
    causationId: text("causation_id"),
  },
  (t) => [
    index("event_log_facility_time").on(t.facilityId, t.occurredAt),
    index("event_log_subject_type_time").on(t.subjectId, t.type, t.occurredAt),
    index("event_log_recorded_at").on(t.recordedAt),
  ],
);

export const school = pgTable("school", {
  id: id(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  address: text("address").notNull(),
  district: text("district").notNull(),
  createdAt: createdAt(),
});

export const staffUser = pgTable(
  "staff_user",
  {
    id: id(),
    email: text("email").notNull().unique(),
    name: text("name").notNull(),
    role: text("role").notNull(),
    schoolId: uuid("school_id").references(() => school.id),
    createdAt: createdAt(),
  },
  (t) => [
    check("staff_user_role", oneOf(t.role, STAFF_ROLES)),
    check(
      "staff_user_school_admin_has_school",
      sql`${t.role} <> 'school_admin' OR ${t.schoolId} IS NOT NULL`,
    ),
  ],
);

export const facility = pgTable(
  "facility",
  {
    id: id(),
    schoolId: uuid("school_id")
      .notNull()
      .references(() => school.id),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    type: text("type").notNull(),
    address: text("address").notNull(),
    district: text("district").notNull(),
    lat: real("lat"),
    lng: real("lng"),
    timezone: text("timezone").notNull().default("Europe/Warsaw"),
    description: text("description").notNull().default(""),
    photoHue: integer("photo_hue").notNull().default(150),
    notice: text("notice"),
    disciplines: text("disciplines").array().notNull().default(sql`'{}'::text[]`),
    amenities: text("amenities").array().notNull().default(sql`'{}'::text[]`),
    /** Pinezka na makiecie mapy, w procentach. */
    mapX: real("map_x").notNull().default(50),
    mapY: real("map_y").notNull().default(50),
    /** Bez FK: plan_version wskazuje na facility, więc odwrotna referencja byłaby cyklem. */
    currentPlanVersionId: uuid("current_plan_version_id"),
    createdAt: createdAt(),
  },
  (t) => [check("facility_type", oneOf(t.type, FACILITY_TYPES))],
);

export const resource = pgTable(
  "resource",
  {
    id: id(),
    facilityId: uuid("facility_id")
      .notNull()
      .references(() => facility.id),
    /** `boisko`, `tor-1` */
    name: text("name").notNull(),
    capacityLabel: text("capacity_label"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("resource_facility_name").on(t.facilityId, t.name)],
);
