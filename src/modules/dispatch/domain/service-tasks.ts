import { DomainError } from "@/src/core/errors";
import type { ServiceTaskStatus } from "@/src/contracts/api/dispatch";

export type ServiceTaskAction = "take" | "complete" | "cancel";
export function serviceTaskTransition(status: ServiceTaskStatus, action: ServiceTaskAction): ServiceTaskStatus {
  if (status === "open" && action === "take") return "in_progress";
  if (status === "in_progress" && action === "complete") return "done";
  if ((status === "open" || status === "in_progress") && action === "cancel") return "cancelled";
  throw new DomainError("service_task_wrong_status");
}
