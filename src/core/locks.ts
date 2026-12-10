import { sql } from "drizzle-orm";
import type { Ctx } from "./ctx";
export async function lockKeys(ctx: Pick<Ctx, "tx">, keys: string[]): Promise<void> {
  for (const key of [...new Set(keys)].sort()) await ctx.tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}
