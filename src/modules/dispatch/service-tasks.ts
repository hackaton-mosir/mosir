import { and, desc, eq, inArray } from "drizzle-orm";
import type { Ctx } from "@/src/core/ctx";
import { DomainError } from "@/src/core/errors";
import { alert, device, facility, serviceTask, staffUser } from "@/src/db/schema";
import { simSetBattery } from "@/src/modules/access";
import {
  CancelServiceTaskRequestSchema, CompleteServiceTaskRequestSchema, ServiceTasksQuerySchema,
  type ServiceTasksQuery, type ServiceTasksResponse,
} from "@/src/contracts/api/dispatch";
import { serviceTaskTransition, type ServiceTaskAction } from "./domain/service-tasks";

export async function listServiceTasks(ctx: Ctx, input: ServiceTasksQuery = {}): Promise<ServiceTasksResponse> {
  const parsed = ServiceTasksQuerySchema.safeParse(input);
  if (!parsed.success) throw new DomainError("validation_failed");
  const rows = await ctx.tx.select({ task: serviceTask, facilitySlug: facility.slug, facilityName: facility.name,
    deviceName: device.name, alertType: alert.type, assigneeName: staffUser.name,
  }).from(serviceTask)
    .innerJoin(facility, eq(facility.id, serviceTask.facilityId))
    .leftJoin(alert, eq(alert.id, serviceTask.alertId))
    .leftJoin(device, eq(device.id, alert.deviceId))
    .leftJoin(staffUser, eq(staffUser.id, serviceTask.assignedTo))
    .where(and(input.status ? eq(serviceTask.status, input.status) : undefined,
      input.facilitySlug ? eq(facility.slug, input.facilitySlug) : undefined))
    .orderBy(desc(serviceTask.createdAt), desc(serviceTask.id));
  return { serverNow: ctx.now.toISOString(), tasks: rows.map(({ task, ...labels }) => ({
    ...task, ...labels, createdAt: task.createdAt.toISOString(),
  })) };
}

async function changeTask(ctx: Ctx, id: string, action: ServiceTaskAction, text?: string): Promise<void> {
  if (ctx.actor.kind !== "staff" || !ctx.actor.id) throw new DomainError("forbidden");
  const [row] = await ctx.tx.select().from(serviceTask).where(eq(serviceTask.id, id));
  if (!row) throw new DomainError("not_found");
  const status = serviceTaskTransition(row.status, action);
  const [changed] = await ctx.tx.update(serviceTask).set({ status,
    ...(action === "take" ? { assignedTo: ctx.actor.id } : {}),
    ...(action === "complete" ? { completionNote: text } : {}),
    ...(action === "cancel" ? { cancellationReason: text } : {}),
  }).where(and(eq(serviceTask.id, id), eq(serviceTask.status, row.status))).returning();
  if (!changed) throw new DomainError("service_task_wrong_status");
  // Use the simulator's battery path: both device views and the battery event stay consistent.
  // The task CAS, battery report and alert resolution commit together in ctx's transaction.
  if (action === "complete" && row.alertId) {
    const [linked] = await ctx.tx.select().from(alert).where(eq(alert.id, row.alertId));
    if ((linked?.type === "LOW_BATTERY" || linked?.type === "TAMPER") && linked.deviceId) {
      if (linked.type === "LOW_BATTERY") await simSetBattery(ctx, linked.deviceId, 100);
      const [resolved] = await ctx.tx.update(alert).set({ status: "resolved", resolvedAt: ctx.now })
        .where(and(eq(alert.id, linked.id), inArray(alert.status, ["open", "acknowledged"]))).returning();
      if (resolved) await ctx.emit("alert.resolved", { alertId: linked.id, type: linked.type, deviceId: linked.deviceId },
        { facilityId: row.facilityId, subjectId: linked.deviceId });
    }
  }
  const options = { facilityId: row.facilityId, subjectId: id };
  if (action === "take") await ctx.emit("service_task.taken", { taskId: id, operatorId: ctx.actor.id }, options);
  else await ctx.emit(action === "complete" ? "service_task.completed" : "service_task.cancelled", { taskId: id }, options);
}
export const takeServiceTask = (ctx: Ctx, id: string) => changeTask(ctx, id, "take");
export function completeServiceTask(ctx: Ctx, id: string, note: string): Promise<void> {
  const parsed = CompleteServiceTaskRequestSchema.safeParse({ note });
  if (!parsed.success) throw new DomainError("validation_failed");
  return changeTask(ctx, id, "complete", parsed.data.note);
}
export function cancelServiceTask(ctx: Ctx, id: string, reason: string): Promise<void> {
  const parsed = CancelServiceTaskRequestSchema.safeParse({ reason });
  if (!parsed.success) throw new DomainError("validation_failed");
  return changeTask(ctx, id, "cancel", parsed.data.reason);
}
