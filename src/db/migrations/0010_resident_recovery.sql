ALTER TABLE reservation ADD COLUMN manage_token_version integer NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE TABLE recovery_limit (
  key text PRIMARY KEY,
  count integer NOT NULL CHECK (count > 0),
  expires_at timestamptz NOT NULL
);
--> statement-breakpoint
ALTER TABLE recovery_limit ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE recovery_limit FROM anon, authenticated;
  END IF;
END $$;
