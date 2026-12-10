import { access } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { db, closeDb } from "@/src/core/db";
import { getEnv } from "@/src/core/env";
import { DomainError } from "@/src/core/errors";
import { logger } from "@/src/core/logger";
import { migrateDb } from "./migrate";
import { truncateAll } from "./truncate";

export async function resetDb(): Promise<void> {
  if (getEnv().DEV_MODULES !== "1") throw new DomainError("not_found");
  await migrateDb();
  await truncateAll(db);
  const seedPath = fileURLToPath(new URL("./seed/index.ts", import.meta.url));
  const exists = await access(seedPath).then(() => true, () => false);
  if (exists) {
    const seed = await import(pathToFileURL(seedPath).href) as { runSeed: () => Promise<void> };
    await seed.runSeed();
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  resetDb().catch((error: unknown) => { logger.error("Reset failed", { error }); process.exitCode = 1; }).finally(closeDb);
}
