import { z } from "zod";
import { ServerTimeShape, UtcInstantSchema } from "./common";

export const IncidentManageSchema = z.object({
  ...ServerTimeShape,
  occurrences: z.array(z.object({
    id: z.uuid(), start: UtcInstantSchema, end: UtcInstantSchema,
    inWindow: z.boolean(), checkedInAt: UtcInstantSchema.nullable(),
    reports: z.array(z.object({ id: z.uuid(), at: UtcInstantSchema, description: z.string() })),
  })),
});
export const DamageHistorySchema = z.object({
  ...ServerTimeShape,
  reports: z.array(z.object({
    id: z.uuid(), at: UtcInstantSchema, description: z.string(), reportingShortCode: z.string(),
    previous: z.object({ shortCode: z.string(), start: UtcInstantSchema, end: UtcInstantSchema, email: z.string().optional() }).nullable(),
  })),
});
export type IncidentManage = z.infer<typeof IncidentManageSchema>;
export type DamageHistory = z.infer<typeof DamageHistorySchema>;
