import { route } from "@/src/server/http";
import { advance } from "@/src/server/dev";
import { AdvanceClockRequestSchema } from "@/src/server/dev-contracts";

export const POST = route({ auth: "dev", body: AdvanceClockRequestSchema, transaction: false,
  handler: ({ minutes }) => advance(minutes),
});
