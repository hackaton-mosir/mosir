import { expect, test } from "vitest";
import { setupTestDb } from "./helpers/db";
import { demoNow, seedDemoStructure } from "./helpers/demo";
import { withCtx } from "@/src/core/ctx";
import { getSettings, putSetting } from "@/src/modules/settings";
const db = setupTestDb();
test("I-U1: owner, school, validation and optimistic versions are enforced", async () => {
  const seed = await seedDemoStructure(db);
  const facilityId = seed.facilities["orlik-husarska"];
  const actor = { id: seed.users.sp31, role: "school_admin" as const, schoolId: seed.schools["sp-31"] };
  const write = (key: string, value: unknown, expectedVersion = 1) => withCtx({ db, now: demoNow }, (ctx) => putSetting(ctx, { facilityId, key, value, expectedVersion, actor }));
  expect(await write("blokady_szkoly", [])).toEqual({ version: 2, conflicts: 0 });
  await expect(write("blokady_szkoly", [])).rejects.toMatchObject({ code: "setting_version_conflict" });
  await expect(write("dlugosc_pinu", 8)).rejects.toMatchObject({ code: "setting_forbidden" });
  await expect(write("cennik", [])).rejects.toMatchObject({ code: "setting_forbidden" });
  await expect(write("blokady_szkoly", "invalid", 2)).rejects.toMatchObject({ code: "validation_failed" });
  const operatorWrite = (value: unknown) => withCtx({ db, now: demoNow }, ctx => putSetting(ctx, {
    facilityId, key: "dlugosc_pinu", value, expectedVersion: 1, actor: { id: seed.users.operator, role: "operator" },
  }));
  for (const value of [3, 9, 4.5, "6"]) await expect(operatorWrite(value)).rejects.toMatchObject({ code: "validation_failed" });
  expect(await operatorWrite(8)).toEqual({ version: 2, conflicts: 0 });
  const settings = await withCtx({ db, now: demoNow }, (ctx) => getSettings(ctx, facilityId, actor));
  expect(settings.find((s) => s.key === "cennik")?.editable).toBe(false);
  await expect(withCtx({ db, now: demoNow }, (ctx) => getSettings(ctx, seed.facilities["sala-rury"], actor))).rejects.toMatchObject({ code: "setting_forbidden" });
});
