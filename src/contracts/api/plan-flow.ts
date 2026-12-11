import { z } from "zod";
import { ServerTimeShape } from "./common";

// Edytor przepływu (reguły i akcje planu jako graf kroków). Ścieżki wskazują miejsce w YAML-u planu.
const PathSchema = z.array(z.union([z.string().max(500), z.number().int().nonnegative()])).max(32);
const CategorySchema = z.enum(["trigger", "condition", "booking", "device", "message", "data", "control", "integration"]);
export const FlowParamSchema = z.object({
  name: z.string(), label: z.string(), kind: z.enum(["expr", "text", "message"]), required: z.boolean(),
  value: z.string().nullable(), path: PathSchema,
});
export const FlowNodeSchema = z.object({
  id: z.string(), path: PathSchema, kind: z.enum(["trigger", "condition", "if", "choose", "call", "set", "wait"]),
  category: CategorySchema, title: z.string(), subtitle: z.string(), code: z.string(), params: z.array(FlowParamSchema),
  lines: z.tuple([z.number().int(), z.number().int()]), col: z.number().int(), row: z.number().int(),
  list: z.object({ path: PathSchema, index: z.number().int() }).optional(), removable: z.boolean(),
});
export const FlowGraphSchema = z.object({
  id: z.string(), kind: z.enum(["rule", "action"]), path: PathSchema, name: z.string(), summary: z.string(),
  nodes: z.array(FlowNodeSchema),
  edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional(), dashed: z.boolean().optional() })),
  slots: z.array(z.object({ id: z.string(), list: PathSchema, index: z.number().int(), col: z.number().int(), row: z.number().int() })),
  lines: z.tuple([z.number().int(), z.number().int()]),
});
export const FlowPaletteGroupSchema = z.object({
  label: z.string(), items: z.array(z.object({ code: z.string(), label: z.string(), category: CategorySchema, hint: z.string() })),
});
export const FlowEditSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("set"), path: PathSchema.min(1), value: z.string().max(10_000).nullable() }).strict(),
  z.object({ op: z.literal("insert"), list: PathSchema.min(1), index: z.number().int().nonnegative(), code: z.string().min(1).max(500) }).strict(),
  z.object({ op: z.literal("remove"), path: PathSchema.min(1) }).strict(),
  z.object({ op: z.literal("add-rule"), name: z.string().min(1).max(120) }).strict(),
  z.object({ op: z.literal("add-action"), name: z.string().min(1).max(120), label: z.string().min(1).max(120) }).strict(),
]);
export const PlanFlowRequestSchema = z.object({ yaml: z.string().max(100_000), edit: FlowEditSchema.optional() }).strict();
export const PlanFlowResponseSchema = z.discriminatedUnion("ok", [
  z.object({ ...ServerTimeShape, ok: z.literal(true), yaml: z.string(), flows: z.array(FlowGraphSchema),
    palette: z.array(FlowPaletteGroupSchema), messages: z.array(z.string()) }),
  z.object({ ...ServerTimeShape, ok: z.literal(false), yaml: z.string(), line: z.number().int(), column: z.number().int(), message: z.string() }),
]);
export type FlowEdit = z.infer<typeof FlowEditSchema>;
export type FlowGraph = z.infer<typeof FlowGraphSchema>;
export type FlowNode = z.infer<typeof FlowNodeSchema>;
export type FlowParam = z.infer<typeof FlowParamSchema>;
export type FlowPaletteGroup = z.infer<typeof FlowPaletteGroupSchema>;
export type PlanFlowResponse = z.infer<typeof PlanFlowResponseSchema>;
