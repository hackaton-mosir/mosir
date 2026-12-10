import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { staffActor, staffFacility } from "./panel";
import type { Session } from "./session";

/** Temporary seam for facility.settings.write / plan.validate / plan.publish in authz.ts. */
export async function schoolManagedFacility(ctx: Ctx, id: string, session: Session | null) {
  if (staffActor(session).role !== "school_admin") throw new DomainError("forbidden");
  return staffFacility(ctx, id, session);
}
