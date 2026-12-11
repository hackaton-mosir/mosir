import { SchoolInput } from "@/src/contracts/staff";
import { route } from "@/src/server/http";
import { addSchool } from "@/src/server/onboarding";
export const POST = route({ auth: { permission: "facility.onboard" }, body: SchoolInput, handler: (input, ctx) => addSchool(ctx, input) });
