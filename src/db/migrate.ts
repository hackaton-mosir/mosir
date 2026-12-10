import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, closeDb, type Db } from "@/src/core/db";
import { logger } from "@/src/core/logger";

export async function migrateDb(database: Db = db): Promise<void> {
  await migrate(database, { migrationsFolder: fileURLToPath(new URL("./migrations", import.meta.url)) });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  migrateDb().catch((error: unknown) => { logger.error("Migration failed", { error }); process.exitCode = 1; }).finally(closeDb);
}
