import type { PoolConfig } from "pg";
import { SUPABASE_ROOT_CA } from "./supabase-ca";

const SUPABASE_HOST = /\.(pooler\.supabase\.com|supabase\.co)$/;
const IDLE_TIMEOUT_MS = 30_000;
const CONNECT_TIMEOUT_MS = 10_000;

/** sslmode in the URL would override the explicit ssl option below, so it is removed. */
function withoutSslMode(connectionString: string): string {
  const url = new URL(connectionString);
  if (!url.searchParams.has("sslmode")) return connectionString;
  url.searchParams.delete("sslmode");
  return url.toString();
}

/** Supabase hosts always get verified TLS; local and CI Postgres stay plain. */
export function poolConfig(connectionString: string, max: number): PoolConfig {
  const base: PoolConfig = {
    connectionString, max, idleTimeoutMillis: IDLE_TIMEOUT_MS, connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
  };
  if (!SUPABASE_HOST.test(new URL(connectionString).hostname)) return base;
  return { ...base, connectionString: withoutSslMode(connectionString), ssl: { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true } };
}
