import { route } from "@/src/server/http";
import { ServiceTasksQuerySchema } from "@/src/contracts/api";
import { listServiceTasks } from "@/src/modules/dispatch";
export const GET = route({ auth: "operator", query: ServiceTasksQuerySchema, handler: (input, ctx) => listServiceTasks(ctx, input) });
