import { EmptyRequestSchema } from "@/src/contracts/api";
import { route } from "@/src/server/http";
import { unavailableStaffCancellation } from "@/src/server/panel";

// The current booking API supports customer cancellation only.
export const POST = route({ auth: "operator", body: EmptyRequestSchema,
  handler: () => unavailableStaffCancellation() });
