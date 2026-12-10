import { route } from "@/src/server/http";
import { resetDemo } from "@/src/server/dev";
import { ResetRequestSchema } from "@/src/server/dev-contracts";

export const POST = route({ auth: "dev", body: ResetRequestSchema, transaction: false, handler: () => resetDemo() });
