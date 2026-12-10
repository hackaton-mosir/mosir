import { beforeAll, afterAll } from "vitest";
import { db, closeDb, type Db } from "@/src/core/db";
import { migrateDb } from "@/src/db/migrate";
import { truncateAll } from "@/src/db/truncate";

let migrated: Promise<void> | undefined;
export const testDb = db;
/** Call once per file. Vitest integration config runs files sequentially. */
export function setupTestDb(): Db {
  beforeAll(async () => {
    const target = new URL(process.env.DATABASE_URL ?? "");
    if (!target.pathname.startsWith("/mosir_test")) throw new Error("Tests require a dedicated mosir_test* database");
    await (migrated ??= migrateDb(db));
    await truncateAll(db);
  });
  afterAll(closeDb);
  return db;
}
export { truncateAll };
