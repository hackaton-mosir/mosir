ALTER TABLE "service_task" ADD COLUMN "assigned_to" uuid;--> statement-breakpoint
ALTER TABLE "service_task" ADD COLUMN "completion_note" text;--> statement-breakpoint
ALTER TABLE "service_task" ADD COLUMN "cancellation_reason" text;