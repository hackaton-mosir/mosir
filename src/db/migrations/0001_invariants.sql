CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
ALTER TABLE calendar_entry ADD CONSTRAINT cal_valid_period CHECK (starts_at < ends_at);
--> statement-breakpoint
ALTER TABLE calendar_entry ADD CONSTRAINT cal_layer_matches_kind CHECK ((layer = 0) = (kind <> 'booking'));
--> statement-breakpoint
ALTER TABLE calendar_entry ADD CONSTRAINT cal_no_double_booking
  EXCLUDE USING gist (resource_id WITH =, (tstzrange(starts_at, ends_at, '[)')) WITH &&)
  WHERE (active AND layer = 1);
--> statement-breakpoint
ALTER TABLE calendar_entry ADD CONSTRAINT cal_no_booking_in_blocked_time
  EXCLUDE USING gist (resource_id WITH =, (tstzrange(starts_at, ends_at, '[)')) WITH &&, layer WITH <>)
  WHERE (active);
--> statement-breakpoint
ALTER TABLE staff_user ADD CONSTRAINT staff_school_required CHECK (role <> 'school_admin' OR school_id IS NOT NULL);
--> statement-breakpoint
ALTER TABLE occurrence ADD CONSTRAINT occurrence_valid_period CHECK (starts_at < ends_at);
--> statement-breakpoint
ALTER TABLE credential_assignment ADD CONSTRAINT assignment_valid_window CHECK (window_start < window_end);
--> statement-breakpoint
ALTER TABLE sim_code ADD CONSTRAINT sim_code_valid_window CHECK (valid_from < valid_to);
--> statement-breakpoint
ALTER TABLE facility ADD CONSTRAINT facility_current_plan_fk FOREIGN KEY (current_plan_version_id) REFERENCES plan_version(id);
