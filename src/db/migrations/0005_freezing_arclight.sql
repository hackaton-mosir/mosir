CREATE TABLE "damage_report" (
	"id" uuid PRIMARY KEY NOT NULL,
	"facility_id" uuid NOT NULL,
	"occurrence_id" uuid NOT NULL,
	"previous_occurrence_id" uuid,
	"reported_at" timestamp with time zone NOT NULL,
	"description" text NOT NULL,
	"photo" "bytea" NOT NULL,
	"photo_type" text NOT NULL,
	CONSTRAINT "damage_report_description_length" CHECK (length("damage_report"."description") BETWEEN 1 AND 1000),
	CONSTRAINT "damage_report_photo_size" CHECK (octet_length("damage_report"."photo") BETWEEN 1 AND 3145728),
	CONSTRAINT "damage_report_photo_type" CHECK ("damage_report"."photo_type" IN ('image/jpeg','image/png','image/webp'))
);
--> statement-breakpoint
CREATE TABLE "incident_check_in" (
	"occurrence_id" uuid PRIMARY KEY NOT NULL,
	"checked_in_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "alert" ALTER COLUMN "device_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "damage_report" ADD CONSTRAINT "damage_report_facility_id_facility_id_fk" FOREIGN KEY ("facility_id") REFERENCES "public"."facility"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "damage_report" ADD CONSTRAINT "damage_report_occurrence_id_occurrence_id_fk" FOREIGN KEY ("occurrence_id") REFERENCES "public"."occurrence"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "damage_report" ADD CONSTRAINT "damage_report_previous_occurrence_id_occurrence_id_fk" FOREIGN KEY ("previous_occurrence_id") REFERENCES "public"."occurrence"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "incident_check_in" ADD CONSTRAINT "incident_check_in_occurrence_id_occurrence_id_fk" FOREIGN KEY ("occurrence_id") REFERENCES "public"."occurrence"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "damage_report_facility_date" ON "damage_report" USING btree ("facility_id","reported_at");--> statement-breakpoint
CREATE INDEX "damage_report_occurrence" ON "damage_report" USING btree ("occurrence_id");