-- Add a lookup index when no existing valid, non-partial btree begins with the FK.
DO $$
DECLARE fk record;
BEGIN
  FOR fk IN
    SELECT conrelid::regclass AS target, conname, conkey
    FROM pg_constraint c
    WHERE contype = 'f' AND connamespace = 'public'::regnamespace
      AND NOT EXISTS (
        SELECT 1 FROM pg_index i JOIN pg_class idx ON idx.oid = i.indexrelid
        JOIN pg_am am ON am.oid = idx.relam
        WHERE i.indrelid = c.conrelid AND i.indisvalid AND i.indpred IS NULL
          AND am.amname = 'btree' AND i.indnkeyatts >= cardinality(c.conkey)
          AND (i.indkey::smallint[])[0:cardinality(c.conkey)-1] = c.conkey
      )
  LOOP
    EXECUTE format('CREATE INDEX %I ON %s (%s)', 'fk_' || md5(fk.target::text || fk.conname), fk.target,
      (SELECT string_agg(quote_ident(attname), ', ' ORDER BY ord)
       FROM unnest(fk.conkey) WITH ORDINALITY AS k(num, ord)
       JOIN pg_attribute ON attrelid = fk.target AND attnum = num));
  END LOOP;
END $$;
