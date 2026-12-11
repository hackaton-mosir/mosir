import { InviteStaff } from "@/src/contracts/staff";
import { route } from "@/src/server/http";
import { inviteStaff, listStaff } from "@/src/server/staff-accounts";
export const GET = route({ auth: { permission: "staff.manage" }, handler: (_input, ctx) => listStaff(ctx) });
export const POST = route({ auth: { permission: "staff.manage" }, body: InviteStaff, handler: async (input, ctx) => {
  const result = await inviteStaff(ctx, input);
  return { id: result.staffUserId };
} });
