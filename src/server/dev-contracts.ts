import { z } from "zod";
import { ServerTimeShape, UtcInstantSchema } from "@/src/contracts/api/common";
export { SetClockRequestSchema, AdvanceClockRequestSchema, ResetRequestSchema } from "@/src/contracts/api/dev";

export const CreateSessionRequestSchema = z.object({ userId: z.uuid() }).strict();
export const SessionAccountsResponseSchema = z.object({ ...ServerTimeShape, accounts: z.array(z.object({
  id: z.uuid(), name: z.string(), role: z.enum(["operator", "school_admin"]), schoolName: z.string().optional(),
})) });
export const DevStateResponseSchema = z.object({
  ...ServerTimeShape,
  pendingJobs: z.array(z.object({ id: z.uuid(), type: z.string(), runAt: UtcInstantSchema, attempts: z.number().int().nonnegative() })),
  activeHolds: z.array(z.object({ shortCode: z.string(), facilitySlug: z.string(), holdExpiresAt: UtcInstantSchema })),
  assignmentsToInstall: z.number().int().nonnegative(), failedJobs: z.number().int().nonnegative(),
});
export const MailboxResponseSchema = z.object({ ...ServerTimeShape, messages: z.array(z.object({
  id: z.uuid(), to: z.string(), subject: z.string(), body: z.string(), sentAt: UtcInstantSchema,
})) });
