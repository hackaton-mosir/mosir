import type { Ctx } from "@/src/core/ctx";
import { PIN_LENGTH, PIN_LENGTH_SETTING } from "@/src/contracts/access";
import { getSettingValues } from "@/src/modules/settings";
import type { FacilityModel } from "@/src/modules/plans";

/** Snapshot once at grant creation; later setting changes must not rotate issued codes. */
export async function grantPinLength(ctx: Pick<Ctx, "tx">, facilityId: string, model: FacilityModel): Promise<number> {
  const values = await getSettingValues(ctx.tx, facilityId);
  const length = values[PIN_LENGTH_SETTING] ?? model.settings[PIN_LENGTH_SETTING]?.default ?? PIN_LENGTH.default;
  if (typeof length !== "number" || !Number.isInteger(length) || length < PIN_LENGTH.min || length > PIN_LENGTH.max) {
    throw new RangeError("Invalid facility PIN length");
  }
  return length;
}
