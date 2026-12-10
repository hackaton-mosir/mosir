import { beforeEach, expect, it } from "vitest";
import { z } from "zod";
import { route, withRequestCtx } from "@/src/server/http";
import { encodeSession } from "@/src/server/session";
import { DomainError } from "@/src/core/errors";
import { eventLog, staffUser } from "@/src/db/schema/core";
import { setupTestDb, truncateAll } from "./helpers/db";

const db = setupTestDb();
beforeEach(() => truncateAll(db));
it("creates a fixed request Ctx with staff/customer actors and correlation IDs", async () => {
  const user = { userId: "00000000-0000-4000-8000-000000000001", sv: 1 };
  await db.insert(staffUser).values({ id: user.userId, email: "actor@test.example", name: "Actor", role: "operator" });
  const req = new Request("http://localhost/api", { headers: { cookie: `session=${encodeSession(user)}`, "x-correlation-id": "actor-test" } });
  await withRequestCtx(req, async (ctx) => {
    expect(ctx.actor).toEqual({ kind: "staff", id: user.userId });
    await ctx.emit("light.switched", { on: true });
  });
  await withRequestCtx(new Request("http://localhost/api"), async (ctx) => { expect(ctx.actor).toEqual({ kind: "customer" }); });
  expect((await db.select().from(eventLog))[0]).toMatchObject({ correlationId: "actor-test", actor: { kind: "staff", id: user.userId } });
});
it("commits successful fake handlers, rolls back domain errors, and awaits typed path params", async () => {
  const post = route({ auth: "public", body: z.object({ fail: z.boolean() }), handler: async (input, ctx) => {
    await ctx.emit("light.switched", { on: true });
    if (input.fail) throw new DomainError("slot_taken");
    return { id: ctx.params.id, at: ctx.now.toISOString() };
  } });
  const invoke = (fail: boolean) => post(new Request("http://localhost/api", { method: "POST", body: JSON.stringify({ fail }) }), { params: Promise.resolve({ id: "facility-id" }) });
  expect((await invoke(true)).status).toBe(409);
  expect(await db.select().from(eventLog)).toHaveLength(0);
  const response = await invoke(false);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({ id: "facility-id", serverNow: expect.any(String) });
  expect(await db.select().from(eventLog)).toHaveLength(1);
});
