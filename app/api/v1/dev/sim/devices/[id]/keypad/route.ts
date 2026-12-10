import { route } from "@/src/server/http";
import { routeId } from "@/src/server/dispatch-routes";
import { KeypadRequestSchema } from "@/src/contracts/api";
import { simKeypad } from "@/src/modules/access";
export const POST = route({ auth: "dev", body: KeypadRequestSchema, handler: (input, ctx) => simKeypad(ctx, routeId(ctx.params.id), input.pin) });
