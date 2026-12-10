import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { setupTestDb } from "./helpers/db";

const db = setupTestDb();

describe("row level security", () => {
  // The Supabase Data API exposes `public`; a table without RLS would be readable with the anon key.
  it("is enabled on every public table so the Data API denies by default", async () => {
    const result = await db.execute<{ tablename: string }>(sql`
      SELECT c.relname AS tablename FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity ORDER BY c.relname`);
    expect(result.rows.map((row) => row.tablename)).toEqual([]);
  });
  it("defines no policies, so only the owner connection can touch data", async () => {
    const result = await db.execute<{ total: number }>(sql`SELECT count(*)::int AS total FROM pg_policies WHERE schemaname = 'public'`);
    expect(result.rows[0].total).toBe(0);
  });
});
