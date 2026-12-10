import { and, count, eq } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { lockKeys } from "@/src/core/locks";
import { instantToLocal } from "@/src/core/time";
import { occurrence, reservation, settingValue } from "@/src/db/schema";
import type { SettingItem } from "@/src/contracts/api/panel";
import { settingsModel, latestSettings, latestSetting } from "../db";
import { settingTypes } from "../registry";
import { assignBlockIds, canEdit } from "../validation";
import type { DateBlock, DateBlockInput } from "../types";
export type SettingsActor = { id?: string; role: "operator" | "school_admin"; schoolId?: string | null };
export async function getSettings(ctx: Ctx, facilityId: string, actor: SettingsActor): Promise<SettingItem[]> {
  const { model, schoolId } = await settingsModel(ctx.tx, facilityId);
  if (actor.role === "school_admin" && actor.schoolId !== schoolId) throw new DomainError("setting_forbidden");
  const rows = await latestSettings(ctx.tx, facilityId);
  return Object.entries(model.settings).map(([key, declaration]) => {
    const row = rows.find((item) => item.key === key);
    return { key, type: declaration.type, label: declaration.label, help: declaration.help, owner: declaration.owner,
      editable: canEdit(actor.role, declaration.owner), value: row?.value ?? declaration.default, version: row?.version ?? 0,
      limits: declaration.limits };
  });
}
export async function putSetting(ctx: Ctx, input: { facilityId: string; key: string; value: unknown; expectedVersion: number; actor: SettingsActor }): Promise<{ version: number; conflicts: number }> {
  const { facilityId, key, actor } = input;
  await lockKeys(ctx, [`settings:${facilityId}`]);
  const { model, schoolId } = await settingsModel(ctx.tx, facilityId);
  const declaration = model.settings[key];
  if (!declaration) throw new DomainError("not_found");
  if (!canEdit(actor.role, declaration.owner) || actor.role === "school_admin" && actor.schoolId !== schoolId) throw new DomainError("setting_forbidden");
  const parsed = settingTypes[declaration.type].validate(input.value, { ...declaration.limits,
    today: instantToLocal(ctx.now, model.timezone).date });
  if (!parsed.success) throw new DomainError("validation_failed", parsed.error.issues);
  const previous = await latestSetting(ctx.tx, facilityId, key);
  if ((previous?.version ?? 0) !== input.expectedVersion) throw new DomainError("setting_version_conflict", { version: previous?.version ?? 0 });
  const value = declaration.type === "date_blocks" ? assignBlockIds(parsed.data as DateBlockInput[], (previous?.value ?? []) as DateBlock[], newId) : parsed.data;
  const version = (previous?.version ?? 0) + 1;
  const conflictedCount = async () => {
    const [row] = await ctx.tx.select({ total: count() }).from(occurrence).innerJoin(reservation, eq(reservation.id, occurrence.reservationId))
      .where(and(eq(reservation.facilityId, facilityId), eq(occurrence.status, "conflicted")));
    return row.total;
  };
  const before = await conflictedCount();
  await ctx.tx.insert(settingValue).values({ id: newId(), facilityId, key, value, version, createdBy: actor.id });
  await ctx.emit("settings.changed", { key, version, owner: declaration.owner }, { facilityId });
  return { version, conflicts: (await conflictedCount()) - before };
}
