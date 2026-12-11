import { z } from "zod";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { getFacilityById, getFacilityBySlug } from "@/src/modules/plans";

export type StaffActor = { id: string; role: "operator" | "school_admin"; schoolId: string | null };
export type Permission = "facility.onboard" | "staff.manage" | "facility.read" | "facility.settings.write" | "facility.secrets.write"
  | "plan.validate" | "plan.publish" | "plan.read" | "reservation.read" | "reservation.cancel" | "report.read"
  | "dispatch.feed" | "dispatch.alerts" | "dispatch.unlock" | "dispatch.service_codes" | "incident.read";
const permissions: Record<StaffActor["role"], readonly Permission[]> = {
  operator: ["facility.onboard", "staff.manage", "facility.read", "plan.read", "reservation.read", "report.read",
    "dispatch.feed", "dispatch.alerts", "dispatch.unlock", "dispatch.service_codes", "incident.read"],
  school_admin: ["facility.read", "facility.settings.write", "facility.secrets.write", "plan.validate", "plan.publish", "plan.read",
    "reservation.read", "reservation.cancel", "report.read", "incident.read"],
};
export function can(actor: StaffActor, permission: Permission): boolean { return permissions[actor.role].includes(permission); }
export function facilityScope(actor: StaffActor): { schoolId?: string } {
  if (actor.role === "operator") return {};
  if (!actor.schoolId) throw new DomainError("forbidden");
  return { schoolId: actor.schoolId };
}
export async function requireFacility(ctx: Ctx, actor: StaffActor, facilityId: string, permission: Permission) {
  if (!can(actor, permission)) throw new DomainError("forbidden");
  const record = z.uuid().safeParse(facilityId).success ? await getFacilityById(ctx.tx, facilityId) : await getFacilityBySlug(ctx.tx, facilityId);
  if (!record) throw new DomainError("not_found");
  const scope = facilityScope(actor);
  if (scope.schoolId && record.schoolId !== scope.schoolId) throw new DomainError("forbidden");
  return record;
}
