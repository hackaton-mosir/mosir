import { sql, getTableName } from "drizzle-orm";
import type { DbExecutor } from "@/src/core/db";
import * as schema from "./schema";

/** Deliberately leaves Drizzle's migration history intact. Caller owns authorization. */
export async function truncateAll(database: DbExecutor): Promise<void> {
  const tables = Object.values(schema).map((table) => sql.identifier(getTableName(table)));
  await database.execute(sql`TRUNCATE TABLE ${sql.join(tables, sql`, `)} RESTART IDENTITY CASCADE`);
}
