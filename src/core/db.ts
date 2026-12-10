import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/src/db/schema";
import { poolConfig } from "./db-config";
import { getEnv } from "./env";
import { logger } from "./logger";

export type Db = NodePgDatabase<typeof schema> & { $client: Pool };
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbExecutor = Db | Tx;
const globalDb = globalThis as typeof globalThis & { mosirPool?: Pool; mosirDb?: Db };
export function getPool(): Pool {
  if (globalDb.mosirPool) return globalDb.mosirPool;
  const { DATABASE_URL, DATABASE_POOL_MAX } = getEnv();
  const pool = new Pool(poolConfig(DATABASE_URL, Number(DATABASE_POOL_MAX)));
  // Poolers may drop idle sockets; without a listener that 'error' event would crash the process.
  pool.on("error", (error) => logger.error("Idle database client failed", { error }));
  return globalDb.mosirPool = pool;
}
export function getDb(): Db { return globalDb.mosirDb ??= drizzle(getPool(), { schema }); }
export const db: Db = new Proxy({} as Db, {
  get: (_target, key) => {
    const instance = getDb();
    const value = Reflect.get(instance, key);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
export async function closeDb(): Promise<void> {
  await globalDb.mosirPool?.end();
  delete globalDb.mosirPool;
  delete globalDb.mosirDb;
}
