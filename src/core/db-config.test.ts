import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";
import { poolConfig } from "./db-config";
import { SUPABASE_ROOT_CA } from "./supabase-ca";

const supabaseUrl = "postgres://postgres.abcdefghijklmnop:s3cret@aws-1-eu-west-1.pooler.supabase.com:6543/postgres";

describe("poolConfig", () => {
  it("verifies Supabase TLS against the pinned root CA", () => {
    const config = poolConfig(supabaseUrl, 5);
    expect(config.ssl).toEqual({ ca: SUPABASE_ROOT_CA, rejectUnauthorized: true });
    expect(config.max).toBe(5);
    expect(config.connectionString).toBe(supabaseUrl);
  });

  it("recognizes the direct Supabase host as well", () => {
    expect(poolConfig("postgres://postgres:pw@db.abcdefghijklmnop.supabase.co:5432/postgres", 10).ssl)
      .toMatchObject({ rejectUnauthorized: true });
  });

  it("drops sslmode from the URL so it cannot override the verified ssl option", () => {
    const config = poolConfig(`${supabaseUrl}?sslmode=require&application_name=mosir`, 10);
    expect(config.connectionString).not.toContain("sslmode");
    expect(config.connectionString).toContain("application_name=mosir");
    expect(config.ssl).toMatchObject({ rejectUnauthorized: true });
  });

  it("leaves local and non-Supabase databases untouched", () => {
    const local = "postgres://mosir:mosir@localhost:5433/mosir";
    const config = poolConfig(local, 10);
    expect(config.ssl).toBeUndefined();
    expect(config.connectionString).toBe(local);
  });

  it("bounds connection attempts and idle time for pooler-backed serverless use", () => {
    const config = poolConfig(supabaseUrl, 10);
    expect(config.connectionTimeoutMillis).toBeGreaterThan(0);
    expect(config.idleTimeoutMillis).toBeGreaterThan(0);
  });
});

describe("DATABASE_POOL_MAX", () => {
  const base = { DEV_MODULES: "1" } as const;
  it("defaults to 10 and accepts a bounded override", () => {
    expect(parseEnv(base).DATABASE_POOL_MAX).toBe("10");
    expect(parseEnv({ ...base, DATABASE_POOL_MAX: "3" }).DATABASE_POOL_MAX).toBe("3");
  });
  it("rejects values that would exhaust the pooler or disable the pool", () => {
    expect(() => parseEnv({ ...base, DATABASE_POOL_MAX: "0" })).toThrow();
    expect(() => parseEnv({ ...base, DATABASE_POOL_MAX: "500" })).toThrow();
    expect(() => parseEnv({ ...base, DATABASE_POOL_MAX: "many" })).toThrow();
  });
});
