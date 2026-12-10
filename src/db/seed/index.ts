import type { Db } from "@/src/core/db";

/** Integration hook: the seed owner replaces this body with deterministic demo data. */
export async function runSeed(database?: Db): Promise<void> {
  void database;
}
