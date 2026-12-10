import { route } from "@/src/server/http";
import { clockView, setClock } from "@/src/server/dev";
import { SetClockRequestSchema } from "@/src/server/dev-contracts";

export const GET = route({ auth: "dev", transaction: false, handler: () => clockView() });
export const POST = route({ auth: "dev", body: SetClockRequestSchema, transaction: false,
  handler: ({ set }) => setClock(new Date(set)),
});
