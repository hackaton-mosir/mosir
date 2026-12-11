import { routeId } from "@/src/server/dispatch-routes";
import { z } from "zod";
import { StaffAssignment } from "@/src/contracts/staff";
import { route } from "@/src/server/http";
import { updateStaff } from "@/src/server/staff-accounts";
export const PATCH = route({ auth: { permission: "staff.manage" }, body: z.union([StaffAssignment, z.object({ disabled: z.boolean() }).strict()]),
  handler: async (input, ctx) => { await updateStaff(ctx, routeId(ctx.params.id), input); return {}; } });
