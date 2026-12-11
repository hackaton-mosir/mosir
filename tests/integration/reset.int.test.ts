import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { resetDb } from "@/src/db/reset";
import { facility, school } from "@/src/db/schema";
import { setupTestDb, truncateAll } from "./helpers/db";

const db = setupTestDb();
const strayId = randomUUID();
const SECRET = "production-like-secret-with-at-least-32-chars";

beforeEach(async () => {
  await truncateAll(db);
  await db.insert(school).values({ id: strayId, name: "Szkoła testowa", slug: "stray-school", address: "ul. Testowa 1" });
});
afterEach(() => vi.unstubAllEnvs());

test("reset throws away whatever was in the database and rebuilds the demo data", async () => {
  await resetDb();

  expect(await db.select().from(school).where(eq(school.id, strayId))).toHaveLength(0);
  expect(await db.select().from(school)).toHaveLength(2);
  expect(await db.select().from(facility)).toHaveLength(5);
});

test("resetting twice gives the same demo data, not a doubled copy", async () => {
  await resetDb();
  await resetDb();

  expect(await db.select().from(school)).toHaveLength(2);
  expect(await db.select().from(facility)).toHaveLength(5);
});

test("reset refuses to run outside demo mode and leaves the data alone", async () => {
  // Outside demo mode the env has no fallback secrets, so give it a complete production-like one.
  vi.stubEnv("DEV_MODULES", "0");
  vi.stubEnv("APP_URL", "https://example.test");
  for (const key of ["SESSION_SECRET", "PIN_SECRET_V1", "LOCK_CHANNEL_SECRET", "PIN_LOOKUP_SECRET", "TOKEN_PEPPER", "MOCK_GATEWAY_SECRET"]) vi.stubEnv(key, SECRET);

  await expect(resetDb()).rejects.toMatchObject({ name: "DomainError", code: "not_found" });

  expect(await db.select().from(school).where(eq(school.id, strayId))).toHaveLength(1);
  expect(await db.select().from(facility)).toHaveLength(0);
});
