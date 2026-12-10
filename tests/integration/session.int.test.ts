import { beforeEach, expect, it, vi, afterEach } from "vitest";
import { POST, DELETE } from "@/app/api/v1/panel/session/route";
import { GET as accounts } from "@/app/api/v1/panel/session/accounts/route";
import { readSession } from "@/src/server/session";
import { SessionAccountsResponseSchema } from "@/src/server/dev-contracts";
import { route } from "@/src/server/http";
import { school, staffUser } from "@/src/db/schema/core";
import { getEnv } from "@/src/core/env";
import { setupTestDb, truncateAll } from "./helpers/db";

const db = setupTestDb();
const operator = "00000000-0000-4000-8000-000000000001";
const director = "00000000-0000-4000-8000-000000000002";
const schoolId = "00000000-0000-4000-8000-000000000003";
beforeEach(async () => {
  await truncateAll(db);
  await db.insert(school).values({ id: schoolId, slug: "sp-31", name: "SP 31", address: "Lublin" });
  await db.insert(staffUser).values([
    { id: operator, email: "operator@example.org", name: "Operator MOSiR", role: "operator" },
    { id: director, email: "director@example.org", name: "Dyrektor SP 31", role: "school_admin", schoolId },
  ]);
});
afterEach(() => vi.unstubAllEnvs());
const login = (userId: string, url = "http://localhost/api/v1/panel/session") => POST(new Request(url, { method: "POST", body: JSON.stringify({ userId }) }));
it("lists demo accounts without emails and creates a signed session based on the database role", async () => {
  const listing = await accounts(new Request("http://localhost/api/v1/panel/session/accounts"));
  const body = SessionAccountsResponseSchema.parse(await listing.json());
  expect(body.accounts).toHaveLength(2);
  expect(body.accounts.find((account) => account.id === director)).toMatchObject({ schoolName: "SP 31", role: "school_admin" });
  expect(JSON.stringify(body)).not.toContain("example.org");
  const response = await login(director);
  const cookie = response.headers.get("set-cookie")!;
  expect(cookie).toContain("HttpOnly; SameSite=Lax; Max-Age=43200");
  expect(readSession(new Request("http://localhost/api", { headers: { cookie } }))).toMatchObject({ userId: director, role: "school_admin", schoolId });
  const secure = await login(operator, "https://sport.example/api/v1/panel/session");
  expect(secure.headers.get("set-cookie")).toContain("Secure");
});
it("rejects unknown accounts, arbitrary roles in the body, and forged sessions", async () => {
  expect((await login("00000000-0000-4000-8000-000000000099")).status).toBe(404);
  const escalation = await POST(new Request("http://localhost/api", { method: "POST", body: JSON.stringify({ userId: director, role: "operator" }) }));
  expect(escalation.status).toBe(400);
  const response = await login(director);
  const cookie = response.headers.get("set-cookie")!.split(";")[0];
  const fake = cookie.replace("session=", "session=modified");
  const protectedRoute = route({ auth: "staff", handler: () => ({}) });
  expect((await protectedRoute(new Request("http://localhost/api", { headers: { cookie: fake } }))).status).toBe(401);
  const operatorRoute = route({ auth: "operator", handler: () => ({}) });
  expect((await operatorRoute(new Request("http://localhost/api", { headers: { cookie } }))).status).toBe(403);
});
it("hides demo login and accounts with DEV_MODULES=0, but permits logout", async () => {
  const env = getEnv();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  vi.stubEnv("DEV_MODULES", "0");
  expect((await login(operator)).status).toBe(404);
  const listing = await accounts(new Request("http://localhost/api/v1/panel/session/accounts"));
  expect(listing.status).toBe(404);
  const response = await DELETE(new Request("http://localhost/api/v1/panel/session", { method: "DELETE" }));
  expect(response.status).toBe(200);
  expect(response.headers.get("set-cookie")).toContain("session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
});
