import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/src/db/schema";
import { getEnv } from "./env";

export type Db = NodePgDatabase<typeof schema> & { $client: Pool };
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbExecutor = Db | Tx;
const globalDb = globalThis as typeof globalThis & { mosirPool?: Pool; mosirDb?: Db };
export function getPool(): Pool {
  return globalDb.mosirPool ??= new Pool({ connectionString: getEnv().DATABASE_URL, max: 10 });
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
