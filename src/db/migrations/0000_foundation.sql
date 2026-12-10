CREATE TABLE "engine_clock" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"offset_ms" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "engine_clock_singleton" CHECK ("engine_clock"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "event_log" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"facility_id" uuid,
	"subject_id" uuid,
	"occurred_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"correlation_id" text NOT NULL,
	"causation_id" text,
	"actor" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "facility" (
	"id" uuid PRIMARY KEY NOT NULL,
	"school_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"address" text NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"timezone" text DEFAULT 'Europe/Warsaw' NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"photo_path" text,
	"amenities" text[] DEFAULT '{}'::text[] NOT NULL,
	"current_plan_version_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "facility_slug_unique" UNIQUE("slug"),
	CONSTRAINT "facility_type_check" CHECK ("facility"."type" IN ('orlik','sala','basen'))
);
--> statement-breakpoint
CREATE TABLE "job" (
	"id" uuid PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb NOT NULL,
	"run_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"retry_after" timestamp with time zone,
	"dedupe_key" text,
	"correlation_id" text,
	"causation_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_status_check" CHECK ("job"."status" IN ('pending','done','failed','cancelled')),
	CONSTRAINT "job_attempts_check" CHECK ("job"."attempts" >= 0)
);
--> statement-breakpoint
CREATE TABLE "resource" (
	"id" uuid PRIMARY KEY NOT NULL,
	"facility_id" uuid NOT NULL,
	"name" text NOT NULL,
	"capacity_label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"address" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "school_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "staff_user" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"school_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_user_email_unique" UNIQUE("email"),
	CONSTRAINT "staff_role_check" CHECK ("staff_user"."role" IN ('operator','school_admin'))
);
--> statement-breakpoint
CREATE TABLE "plan_version" (
	"id" uuid PRIMARY KEY NOT NULL,
	"facility_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"yaml" text NOT NULL,
	"compiled" jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_by" uuid,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_status_check" CHECK ("plan_version"."status" IN ('draft','published','archived')),
	CONSTRAINT "plan_number_positive" CHECK ("plan_version"."number" > 0)
);
--> statement-breakpoint
CREATE TABLE "setting_value" (
	"id" uuid PRIMARY KEY NOT NULL,
	"facility_id" uuid NOT NULL,
	"key" text NOT NULL,
	"version" integer NOT NULL,
	"value" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "setting_version_positive" CHECK ("setting_value"."version" > 0)
);
--> statement-breakpoint
CREATE TABLE "calendar_entry" (
	"id" uuid PRIMARY KEY NOT NULL,
	"resource_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"layer" smallint NOT NULL,
	"kind" text NOT NULL,
	"source_key" text NOT NULL,
	"public_note" text,
	"expires_at" timestamp with time zone,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cal_layer_check" CHECK ("calendar_entry"."layer" IN (0,1)),
	CONSTRAINT "cal_kind_check" CHECK ("calendar_entry"."kind" IN ('school','maintenance','booking'))
);
--> statement-breakpoint
CREATE TABLE "occurrence" (
	"id" uuid PRIMARY KEY NOT NULL,
	"reservation_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"slots_count" integer NOT NULL,
	"price_amount" integer NOT NULL,
	"status" text NOT NULL,
	"replaced_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "occurrence_status_check" CHECK ("occurrence"."status" IN ('active','completed','cancelled','conflicted','rebooked','refunded')),
	CONSTRAINT "occurrence_slots_positive" CHECK ("occurrence"."slots_count" > 0),
	CONSTRAINT "occurrence_amount_check" CHECK ("occurrence"."price_amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "reservation" (
	"id" uuid PRIMARY KEY NOT NULL,
	"facility_id" uuid NOT NULL,
	"resource_id" uuid NOT NULL,
	"plan_version_id" uuid NOT NULL,
	"type" text NOT NULL,
	"recurrence" jsonb,
	"status" text NOT NULL,
	"email" text,
	"email_hash" text NOT NULL,
	"price_amount" integer NOT NULL,
	"pricing_version" text NOT NULL,
	"hold_expires_at" timestamp with time zone,
	"manage_token_hash" text NOT NULL,
	"manage_token_expires_at" timestamp with time zone NOT NULL,
	"idempotency_key" text NOT NULL,
	"confirmed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"cancel_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservation_manage_token_hash_unique" UNIQUE("manage_token_hash"),
	CONSTRAINT "reservation_idempotency_key_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "reservation_type_check" CHECK ("reservation"."type" IN ('single','recurring')),
	CONSTRAINT "reservation_status_check" CHECK ("reservation"."status" IN ('held','confirmed','expired','cancelled','completed')),
	CONSTRAINT "reservation_amount_check" CHECK ("reservation"."price_amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "mock_gateway_session" (
	"id" uuid PRIMARY KEY NOT NULL,
	"amount" integer NOT NULL,
	"return_url" text NOT NULL,
	"webhook_url" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"external_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mock_gateway_session_external_id_unique" UNIQUE("external_id"),
	CONSTRAINT "gateway_amount_positive" CHECK ("mock_gateway_session"."amount" > 0),
	CONSTRAINT "gateway_status_check" CHECK ("mock_gateway_session"."status" IN ('pending','paid','failed','expired','cancelled','refunded'))
);
--> statement-breakpoint
CREATE TABLE "payment" (
	"id" uuid PRIMARY KEY NOT NULL,
	"reservation_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"external_id" text,
	"amount" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"paid_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_status_check" CHECK ("payment"."status" IN ('pending','paid','failed','expired','refunded','partially_refunded')),
	CONSTRAINT "payment_amount_positive" CHECK ("payment"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "refund" (
	"id" uuid PRIMARY KEY NOT NULL,
	"payment_id" uuid NOT NULL,
	"occurrence_ids" uuid[] NOT NULL,
	"amount" integer NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refund_amount_positive" CHECK ("refund"."amount" > 0),
	CONSTRAINT "refund_status_check" CHECK ("refund"."status" IN ('pending','succeeded','failed'))
);
--> statement-breakpoint
CREATE TABLE "access_grant" (
	"id" uuid PRIMARY KEY NOT NULL,
	"reservation_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"path_name" text NOT NULL,
	"status" text NOT NULL,
	"key_version" integer DEFAULT 1 NOT NULL,
	"pin_version" integer DEFAULT 1 NOT NULL,
	"pin_lookup" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "grant_status_check" CHECK ("access_grant"."status" IN ('pending','active','revoked','expired')),
	CONSTRAINT "grant_version_positive" CHECK ("access_grant"."key_version" > 0 AND "access_grant"."pin_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "access_point" (
	"id" uuid PRIMARY KEY NOT NULL,
	"facility_id" uuid NOT NULL,
	"name" text NOT NULL,
	"device_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "credential_assignment" (
	"id" uuid PRIMARY KEY NOT NULL,
	"grant_id" uuid NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"access_point_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	"pin_lookup" text NOT NULL,
	"status" text DEFAULT 'to_install' NOT NULL,
	"device_code_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_status_check" CHECK ("credential_assignment"."status" IN ('to_install','installed','to_remove','removed'))
);
--> statement-breakpoint
CREATE TABLE "device" (
	"id" uuid PRIMARY KEY NOT NULL,
	"facility_id" uuid NOT NULL,
	"name" text NOT NULL,
	"driver" text NOT NULL,
	"config" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"online" boolean DEFAULT true NOT NULL,
	"battery_pct" integer,
	"last_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "device_battery_range" CHECK ("device"."battery_pct" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "sim_code" (
	"id" uuid PRIMARY KEY NOT NULL,
	"device_id" uuid NOT NULL,
	"pin" text NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone NOT NULL,
	"ref" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sim_code_ref_unique" UNIQUE("ref")
);
--> statement-breakpoint
CREATE TABLE "sim_device" (
	"device_id" uuid PRIMARY KEY NOT NULL,
	"locked" boolean DEFAULT true NOT NULL,
	"online" boolean DEFAULT true NOT NULL,
	"battery_pct" integer DEFAULT 100 NOT NULL,
	"keypad_locked_until" timestamp with time zone,
	"switch_on" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sim_battery_range" CHECK ("sim_device"."battery_pct" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "alert" (
	"id" uuid PRIMARY KEY NOT NULL,
	"facility_id" uuid NOT NULL,
	"device_id" uuid NOT NULL,
	"type" text NOT NULL,
	"severity" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alert_status_check" CHECK ("alert"."status" IN ('open','acknowledged','resolved'))
);
--> statement-breakpoint
CREATE TABLE "service_task" (
	"id" uuid PRIMARY KEY NOT NULL,
	"alert_id" uuid,
	"facility_id" uuid NOT NULL,
	"description" text NOT NULL,
	"bring" text[] DEFAULT '{}'::text[] NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_task_status_check" CHECK ("service_task"."status" IN ('open','in_progress','done','cancelled'))
);
--> statement-breakpoint
CREATE TABLE "dev_mailbox" (
	"id" uuid PRIMARY KEY NOT NULL,
	"to" text NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_log" ADD CONSTRAINT "event_log_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facility" ADD CONSTRAINT "facility_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resource" ADD CONSTRAINT "resource_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_user" ADD CONSTRAINT "staff_user_school_id_school_id_fk" FOREIGN KEY ("school_id") REFERENCES "public"."school"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_version" ADD CONSTRAINT "plan_version_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_version" ADD CONSTRAINT "plan_version_created_by_staff_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setting_value" ADD CONSTRAINT "setting_value_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "setting_value" ADD CONSTRAINT "setting_value_created_by_staff_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."staff_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_entry" ADD CONSTRAINT "calendar_entry_resource_id_resource_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."resource"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_entry" ADD CONSTRAINT "calendar_entry_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occurrence" ADD CONSTRAINT "occurrence_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "occurrence" ADD CONSTRAINT "occurrence_replaced_by_id_occurrence_id_fk" FOREIGN KEY ("replaced_by_id") REFERENCES "public"."occurrence"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_resource_id_resource_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."resource"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_plan_version_id_plan_version_id_fk" FOREIGN KEY ("plan_version_id") REFERENCES "public"."plan_version"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund" ADD CONSTRAINT "refund_payment_id_payment_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_grant" ADD CONSTRAINT "access_grant_reservation_id_reservation_id_fk" FOREIGN KEY ("reservation_id") REFERENCES "public"."reservation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_grant" ADD CONSTRAINT "access_grant_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_point" ADD CONSTRAINT "access_point_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_point" ADD CONSTRAINT "access_point_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."device"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_assignment" ADD CONSTRAINT "credential_assignment_grant_id_access_grant_id_fk" FOREIGN KEY ("grant_id") REFERENCES "public"."access_grant"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_assignment" ADD CONSTRAINT "credential_assignment_occurrence_id_occurrence_id_fk" FOREIGN KEY ("occurrence_id") REFERENCES "public"."occurrence"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_assignment" ADD CONSTRAINT "credential_assignment_access_point_id_access_point_id_fk" FOREIGN KEY ("access_point_id") REFERENCES "public"."access_point"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credential_assignment" ADD CONSTRAINT "credential_assignment_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."device"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "device" ADD CONSTRAINT "device_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_code" ADD CONSTRAINT "sim_code_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."device"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sim_device" ADD CONSTRAINT "sim_device_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."device"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert" ADD CONSTRAINT "alert_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert" ADD CONSTRAINT "alert_device_id_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."device"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_task" ADD CONSTRAINT "service_task_alert_id_alert_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alert"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service_task" ADD CONSTRAINT "service_task_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "event_facility_time" ON "event_log" USING btree ("facility_id","occurred_at");--> statement-breakpoint
CREATE INDEX "event_subject_type_time" ON "event_log" USING btree ("subject_id","type","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "job_pending_dedupe" ON "job" USING btree ("dedupe_key") WHERE "job"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "job_status_run_at" ON "job" USING btree ("status","run_at");--> statement-breakpoint
CREATE UNIQUE INDEX "resource_facility_name" ON "resource" USING btree ("facility_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "plan_facility_number" ON "plan_version" USING btree ("facility_id","number");--> statement-breakpoint
CREATE UNIQUE INDEX "plan_one_published" ON "plan_version" USING btree ("facility_id") WHERE "plan_version"."status" = 'published';--> statement-breakpoint
CREATE UNIQUE INDEX "setting_facility_key_version" ON "setting_value" USING btree ("facility_id","key","version");--> statement-breakpoint
CREATE INDEX "cal_resource_time" ON "calendar_entry" USING btree ("resource_id","starts_at");--> statement-breakpoint
CREATE INDEX "occurrence_reservation" ON "occurrence" USING btree ("reservation_id");--> statement-breakpoint
CREATE INDEX "occurrence_starts" ON "occurrence" USING btree ("starts_at");--> statement-breakpoint
CREATE INDEX "reservation_email_status" ON "reservation" USING btree ("email_hash","status");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_provider_external" ON "payment" USING btree ("provider","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_one_paid" ON "payment" USING btree ("reservation_id") WHERE "payment"."status" = 'paid';--> statement-breakpoint
CREATE INDEX "grant_reservation" ON "access_grant" USING btree ("reservation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "access_point_facility_name" ON "access_point" USING btree ("facility_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_grant_occurrence_point" ON "credential_assignment" USING btree ("grant_id","occurrence_id","access_point_id");--> statement-breakpoint
CREATE UNIQUE INDEX "device_facility_name" ON "device" USING btree ("facility_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "alert_unresolved_device_type" ON "alert" USING btree ("device_id","type") WHERE "alert"."status" <> 'resolved';