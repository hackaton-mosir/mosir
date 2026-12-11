import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { POST as invite, GET as listStaff } from "@/app/api/v1/panel/staff/route";
import { PATCH as update } from "@/app/api/v1/panel/staff/[id]/route";
import { POST as resend } from "@/app/api/v1/panel/staff/[id]/resend-invite/route";
import { POST as password } from "@/app/api/v1/panel/password/route";
import { POST as reset } from "@/app/api/v1/panel/password/reset-request/route";
import { POST as login } from "@/app/api/v1/panel/login/route";
import { GET as session } from "@/app/api/v1/panel/session/route";
import { GET as onboarding } from "@/app/api/v1/panel/onboarding/route";
import { POST as addSchool } from "@/app/api/v1/panel/onboarding/schools/route";
import { POST as addFacility } from "@/app/api/v1/panel/onboarding/facilities/route";
import { PATCH as facilityStatus } from "@/app/api/v1/panel/onboarding/facilities/[id]/route";
import { withCtx } from "@/src/core/ctx";
import { newId } from "@/src/core/ids";
import { pgCode } from "@/src/core/errors";
import { devMailbox, eventLog, facility, recoveryLimit, school, staffToken, staffUser } from "@/src/db/schema";
import { issueStaffToken, consumeStaffToken, staffTokenHash } from "@/src/server/staff-tokens";
import { encodeSession, resolveStaffSession, decodeSession } from "@/src/server/session";
import { requestReservationLinks } from "@/src/server/recovery";
import { requestStaffReset } from "@/src/server/staff-accounts";
import { updateStaff } from "@/src/server/staff-accounts";
import { publicFacility, facilitiesView } from "@/src/server/public";
import { getListing, searchListings } from "@/src/server/portal";
import { loadCatalog } from "@/src/server/catalog";
import { hold, seriesPreview } from "@/src/modules/booking";
import { getFacilityById } from "@/src/modules/plans";
import { httpSetup, loginHttp, request, params, singleInput, demoNow } from "../http/helpers";

beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-15T16:00:00Z")); });
afterAll(() => vi.useRealTimers());
const f = httpSetup(), secret = "moje-nowe-haslo-do-panelu";
const run = <T>(fn: Parameters<typeof withCtx<T>>[1], now = demoNow) => withCtx({ db: f.db, now }, fn);
const operatorCookie = () => loginHttp(f.seed.users.operator);
const authParams = (id: string) => params({ id });
const input = () => ({ email: `${newId()}@example.test`, name: "Nowy administrator", role: "school_admin", schoolId: f.seed.schools["sp-31"] });
async function invitation() {
  const data = input(), cookie = await operatorCookie();
  const response = await invite(request("panel/staff", "POST", data, { cookie }));
  expect(response.status, await response.clone().text()).toBe(200);
  const { id } = await response.json();
  const mail = (await f.db.select().from(devMailbox).where(eq(devMailbox.to, data.email)))[0];
  const token = mail.body.match(/\/panel\/haslo\/([\w-]{43})/)![1];
  return { id: id as string, token, data, cookie, mail };
}

it("stores only hashes and engine expiry; requires matching purpose, single use and strict expiry", async () => {
  const id = f.seed.users.sp31;
  const token = await run(ctx => issueStaffToken(ctx, id, "invite"));
  const [stored] = await f.db.select().from(staffToken);
  expect(stored.tokenHash).toEqual(staffTokenHash(token.token));
  expect(stored.expiresAt).toEqual(new Date(+demoNow + 72 * 3600000));
  expect(JSON.stringify(stored)).not.toContain(token.token);
  await expect(run(ctx => consumeStaffToken(ctx, token.token, "reset"))).rejects.toMatchObject({ code: "not_found" });
  await run(ctx => consumeStaffToken(ctx, token.token, "invite"));
  await expect(run(ctx => consumeStaffToken(ctx, token.token, "invite"))).rejects.toMatchObject({ code: "not_found" });
  const reset = await run(ctx => issueStaffToken(ctx, id, "reset"));
  expect(reset.expiresAt).toEqual(new Date(+demoNow + 3600000));
  await expect(run(ctx => consumeStaffToken(ctx, reset.token), reset.expiresAt)).rejects.toMatchObject({ code: "not_found" });
  await expect(run(ctx => consumeStaffToken(ctx, "x".repeat(43)))).rejects.toMatchObject({ code: "not_found" });
});
it("new resets invalidate all previous unused links, and rollback leaves a token usable", async () => {
  const id = f.seed.users.sp31;
  const invite = await run(ctx => issueStaffToken(ctx, id, "invite"));
  const first = await run(ctx => issueStaffToken(ctx, id, "reset"));
  const second = await run(ctx => issueStaffToken(ctx, id, "reset"));
  for (const old of [invite, first]) await expect(run(ctx => consumeStaffToken(ctx, old.token))).rejects.toMatchObject({ code: "not_found" });
  await expect(run(async ctx => { await consumeStaffToken(ctx, second.token); throw new Error("rollback"); })).rejects.toThrow("rollback");
  await expect(run(ctx => consumeStaffToken(ctx, second.token))).resolves.toMatchObject({ purpose: "reset" });
});
it("invite → dev mail → password → session → password login, with no secrets in events", async () => {
  const { id, token, data, mail } = await invitation();
  expect(mail.subject).toBe("Ustaw hasło do panelu Sport po dzwonku");
  expect((await f.db.select().from(staffUser).where(eq(staffUser.id, id)))[0].passwordHash).toBeNull();
  await f.db.update(staffUser).set({ failedLogins: 5, lockedUntil: new Date(+demoNow + 900000) }).where(eq(staffUser.id, id));
  const bad = await password(request("panel/password", "POST", { token, password: "password1234" }));
  expect(bad.status).toBe(400);
  expect((await f.db.select().from(staffToken).where(eq(staffToken.staffUserId, id)))[0].usedAt).toBeNull();
  const response = await password(request("panel/password", "POST", { token, password: secret }));
  expect(response.status).toBe(200);
  const cookie = response.headers.get("set-cookie")!;
  expect(cookie).toContain("HttpOnly");
  expect((await session(request("panel/session", "GET", undefined, { cookie }))).status).toBe(200);
  const [account] = await f.db.select().from(staffUser).where(eq(staffUser.id, id));
  expect(account).toMatchObject({ sessionVersion: 2, failedLogins: 0, lockedUntil: null });
  expect(account.passwordHash).toMatch(/^scrypt\$/);
  expect((await login(request("panel/login", "POST", { email: data.email, password: secret }))).status).toBe(303);
  expect((await password(request("panel/password", "POST", { token, password: secret }))).status).toBe(404);
  const events = await f.db.select().from(eventLog);
  for (const sensitive of [data.email, secret, token]) expect(JSON.stringify(events)).not.toContain(sensitive);
});
it("exactly one concurrent password submission consumes the token", async () => {
  const { token } = await invitation();
  const results = await Promise.all([1, 2].map(() => password(request("panel/password", "POST", { token, password: secret }))));
  expect(results.map(r => r.status).sort()).toEqual([200, 404]);
});
it("resending an invite revokes the first link and rejects already configured accounts", async () => {
  const { token, id, cookie, data } = await invitation();
  expect((await resend(request(`panel/staff/${id}/resend-invite`, "POST", {}, { cookie }), authParams(id))).status).toBe(200);
  await expect(run(ctx => consumeStaffToken(ctx, token))).rejects.toMatchObject({ code: "not_found" });
  expect(await f.db.select().from(devMailbox).where(eq(devMailbox.to, data.email))).toHaveLength(2);
  expect((await resend(request("panel/staff/x/resend-invite", "POST", {}, { cookie }), authParams(f.seed.users.sp31))).status).toBe(400);
});
it("reset replies identically for known, unknown and disabled emails, with a durable 3/h limit", async () => {
  const known = "dyrektor.sp31@example.com", missing = `${newId()}@example.test`;
  const bodies: string[] = [];
  for (const email of [known, missing]) {
    for (let i = 0; i < 4; i++) {
      const response = await reset(request("panel/password/reset-request", "POST", { email: ` ${email.toUpperCase()} ` }));
      expect(response.status).toBe(200); bodies.push(await response.text());
    }
  }
  await f.db.update(staffUser).set({ disabledAt: demoNow }).where(eq(staffUser.id, f.seed.users.lo9));
  bodies.push(await (await reset(request("panel/password/reset-request", "POST", { email: "dyrektor.lo9@example.com" }))).text());
  expect(new Set(bodies).size).toBe(1);
  expect(await f.db.select().from(devMailbox)).toHaveLength(3);
  const tokens = await f.db.select().from(staffToken).where(eq(staffToken.staffUserId, f.seed.users.sp31));
  expect(tokens).toHaveLength(3); expect(tokens.filter(t => !t.usedAt)).toHaveLength(1);
  expect((await f.db.select().from(recoveryLimit)).map(r => r.count).sort()).toEqual([1, 3, 3]);
  const mails = await f.db.select().from(devMailbox); expect(mails[0].subject).toContain("Zresetuj hasło");
  const token = mails.at(-1)!.body.match(/\/panel\/haslo\/([\w-]{43})/)![1];
  const oldCookie = `session=${encodeSession({ userId: f.seed.users.sp31, sv: 1 })}`;
  expect((await password(request("panel/password", "POST", { token, password: secret }))).status).toBe(200);
  expect((await session(request("panel/session", "GET", undefined, { cookie: oldCookie }))).status).toBe(401);
  await f.db.update(recoveryLimit).set({ expiresAt: demoNow });
  expect((await reset(request("panel/password/reset-request", "POST", { email: known }))).status).toBe(200);
  expect(await f.db.select().from(devMailbox)).toHaveLength(4);
});
it("concurrent reset requests cannot bypass the durable email limit", async () => {
  const responses = await Promise.all(Array.from({ length: 6 }, () => reset(request("panel/password/reset-request", "POST", { email: "dyrektor.sp31@example.com" }))));
  expect(responses.every(r => r.status === 200)).toBe(true);
  expect(await f.db.select().from(devMailbox)).toHaveLength(3);
});
it("role, school, disable and re-enable changes revoke sessions and unused links", async () => {
  const cookie = await operatorCookie(), id = f.seed.users.sp31;
  const mutate = (body: unknown) => update(request(`panel/staff/${id}`, "PATCH", body, { cookie }), authParams(id));
  const oldSession = () => decodeSession(encodeSession({ userId: id, sv: 1 }));
  const token = await run(ctx => issueStaffToken(ctx, id, "reset"));
  expect((await mutate({ role: "school_admin", schoolId: f.seed.schools["lo-9"] })).status).toBe(200);
  expect(await resolveStaffSession(oldSession())).toBeNull();
  await expect(run(ctx => consumeStaffToken(ctx, token.token))).rejects.toMatchObject({ code: "not_found" });
  const fresh = `session=${encodeSession({ userId: id, sv: 2 })}`;
  expect((await mutate({ disabled: true })).status).toBe(200);
  expect((await session(request("panel/session", "GET", undefined, { cookie: fresh }))).status).toBe(401);
  expect((await mutate({ disabled: false })).status).toBe(200);
  expect((await session(request("panel/session", "GET", undefined, { cookie: fresh }))).status).toBe(401);
  expect((await mutate({ role: "operator", schoolId: null })).status).toBe(200);
  expect((await f.db.select().from(staffUser).where(eq(staffUser.id, id)))[0]).toMatchObject({ role: "operator", schoolId: null, sessionVersion: 5 });
});
it("protects self-disable and the last operator, including concurrent demotions", async () => {
  const cookie = await operatorCookie(), id = f.seed.users.operator;
  expect((await update(request(`panel/staff/${id}`, "PATCH", { disabled: true }, { cookie }), authParams(id))).status).toBe(400);
  expect((await update(request(`panel/staff/${id}`, "PATCH", { role: "school_admin", schoolId: f.seed.schools["sp-31"] }, { cookie }), authParams(id))).status).toBe(400);
  const other = newId();
  await f.db.insert(staffUser).values({ id: other, name: "Operator 2", email: `${newId()}@example.test`, role: "operator" });
  const outcomes = await Promise.allSettled([id, other].map(target => withCtx({ db: f.db, now: demoNow, actor: { kind: "staff", id } }, ctx => updateStaff(ctx, target, { role: "school_admin", schoolId: f.seed.schools["sp-31"] }))));
  expect(outcomes.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(await f.db.select().from(staffUser).where(and(eq(staffUser.role, "operator"), isNull(staffUser.disabledAt)))).toHaveLength(1);
});
it("validates account role/school in HTTP and raw SQL", async () => {
  const cookie = await operatorCookie();
  for (const extra of [{ role: "operator", schoolId: f.seed.schools["sp-31"] }, { role: "school_admin", schoolId: null }]) {
    expect((await invite(request("panel/staff", "POST", { ...input(), ...extra }, { cookie }))).status).toBe(400);
  }
  const error = await f.db.insert(staffUser).values({ id: newId(), email: "bad@example.test", name: "Bad", role: "operator", schoolId: f.seed.schools["sp-31"] }).catch(e => e);
  expect(pgCode(error)?.constraint).toBe("staff_operator_school_check");
  const data = input();
  expect((await invite(request("panel/staff", "POST", data, { cookie }))).status).toBe(200);
  expect((await invite(request("panel/staff", "POST", data, { cookie }))).status).toBe(400);
});
it("school administrators get 403 on all staff and onboarding routes", async () => {
  const cookie = await loginHttp(f.seed.users.sp31), id = f.seed.users.operator;
  const cases = [
    () => listStaff(request("panel/staff", "GET", undefined, { cookie })),
    () => invite(request("panel/staff", "POST", input(), { cookie })),
    () => update(request(`panel/staff/${id}`, "PATCH", { disabled: true }, { cookie }), authParams(id)),
    () => resend(request(`panel/staff/${id}/resend-invite`, "POST", {}, { cookie }), authParams(id)),
    () => onboarding(request("panel/onboarding", "GET", undefined, { cookie })),
    () => addSchool(request("panel/onboarding/schools", "POST", { name: "School", slug: "school", address: "Lublin" }, { cookie })),
    () => addFacility(request("panel/onboarding/facilities", "POST", {}, { cookie })),
    () => facilityStatus(request(`panel/onboarding/facilities/${f.seed.facilities["sala-rury"]}`, "PATCH", { disabled: true }, { cookie }), authParams(f.seed.facilities["sala-rury"])),
  ];
  for (const call of cases) expect((await call()).status).toBe(403);
  expect((await listStaff(request("panel/staff"))).status).toBe(401);
});
it("onboards a school and facility from a published template, then activates it", async () => {
  const cookie = await operatorCookie();
  const response = await addSchool(request("panel/onboarding/schools", "POST", { name: "Nowa szkoła", slug: "nowa-szkola", address: "Lublin" }, { cookie }));
  expect(response.status).toBe(200); const schoolId = (await response.json()).id;
  const created = await addFacility(request("panel/onboarding/facilities", "POST", { schoolId, templateId: f.seed.facilities["orlik-husarska"], name: "Nowy Orlik", slug: "nowy-orlik", address: "Lublin 42" }, { cookie }));
  expect(created.status, await created.clone().text()).toBe(200); const id = (await created.json()).id;
  const record = await getFacilityById(f.db, id);
  expect(record).toMatchObject({ schoolId, disabledAt: demoNow, model: { name: "Nowy Orlik", slug: "nowy-orlik", school: "Nowa szkoła" } });
  expect(await getListing("nowy-orlik")).toBeNull();
  expect((await facilityStatus(request(`panel/onboarding/facilities/${id}`, "PATCH", { disabled: false }, { cookie }), authParams(id))).status).toBe(200);
  expect(await getListing("nowy-orlik")).toMatchObject({ title: "Nowy Orlik" });
  expect(await f.db.select().from(school).where(eq(school.id, schoolId))).toHaveLength(1);
});
it("disabled facilities disappear even with a cached catalog and refuse new single and series bookings", async () => {
  const cached = await loadCatalog(f.db), id = f.seed.facilities["orlik-husarska"], cookie = await operatorCookie();
  expect((await facilityStatus(request(`panel/onboarding/facilities/${id}`, "PATCH", { disabled: true }, { cookie }), authParams(id))).status).toBe(200);
  expect(await getListing("orlik-husarska", cached)).toBeNull();
  expect((await searchListings({}, cached)).listings.some(l => l.slug === "orlik-husarska")).toBe(false);
  await expect(run(ctx => publicFacility(ctx, "orlik-husarska"))).rejects.toMatchObject({ code: "not_found" });
  expect((await run(ctx => facilitiesView(ctx, {}))).items.some(i => i.slug === "orlik-husarska")).toBe(false);
  await expect(run(ctx => hold(ctx, singleInput(), { idempotencyKey: newId() }))).rejects.toMatchObject({ code: "not_found" });
  await expect(run(ctx => seriesPreview(ctx, "orlik-husarska", { weekdays: [2], timeFrom: "19:00", slots: 1, dateFrom: "2026-12-15", dateTo: "2026-12-29" }))).rejects.toMatchObject({ code: "not_found" });
  expect((await f.db.select().from(facility).where(eq(facility.id, id)))[0].disabledAt).toEqual(demoNow);
});

it("resident wall-time cleanup cannot erase a staff reset bucket running on an earlier engine clock", async () => {
  const earlier = new Date(+demoNow - 24 * 3600000), email = "dyrektor.sp31@example.com";
  for (let i = 0; i < 3; i++) await run(ctx => requestStaffReset(ctx, email), earlier);
  await run(ctx => requestReservationLinks(ctx, "missing@example.test", "test-ip"));
  await run(ctx => requestStaffReset(ctx, email), earlier);
  expect(await f.db.select().from(devMailbox)).toHaveLength(3);
});
