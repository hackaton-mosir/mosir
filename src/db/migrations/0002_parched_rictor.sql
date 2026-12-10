ALTER TABLE "access_grant" ALTER COLUMN "reservation_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "credential_assignment" ALTER COLUMN "occurrence_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "access_grant" ADD COLUMN "kind" text DEFAULT 'reservation' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "assignment_service_grant" ON "credential_assignment" USING btree ("grant_id") WHERE "credential_assignment"."occurrence_id" IS NULL;--> statement-breakpoint
ALTER TABLE "access_grant" ADD CONSTRAINT "grant_kind_reservation_check" CHECK (("access_grant"."kind" = 'reservation' AND "access_grant"."reservation_id" IS NOT NULL) OR ("access_grant"."kind" = 'service' AND "access_grant"."reservation_id" IS NULL));--> statement-breakpoint
-- Discard legacy plaintext simulator memory; active assignments are reinstalled as HMACs.
DELETE FROM sim_code;--> statement-breakpoint
UPDATE credential_assignment SET status = 'to_install', device_code_ref = NULL WHERE status = 'installed';--> statement-breakpoint
INSERT INTO job (id, type, payload, run_at, dedupe_key, correlation_id)
SELECT gen_random_uuid(), 'access.reconcile_device', jsonb_build_object('deviceId', device_id),
  now() + COALESCE((SELECT offset_ms FROM engine_clock WHERE id = 1), 0) * interval '1 millisecond',
  'reconcile:' || device_id, gen_random_uuid()::text
FROM credential_assignment WHERE status IN ('to_install', 'to_remove') GROUP BY device_id
ON CONFLICT (dedupe_key) WHERE status = 'pending' DO NOTHING;
