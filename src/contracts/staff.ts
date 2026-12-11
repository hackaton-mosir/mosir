import { z } from "zod";
export const StaffEmail = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const StaffAssignment = z.discriminatedUnion("role", [
  z.object({ role: z.literal("operator"), schoolId: z.null() }),
  z.object({ role: z.literal("school_admin"), schoolId: z.uuid() }),
]);
export const InviteStaff = z.object({ email: StaffEmail, name: z.string().trim().min(1).max(120) }).and(StaffAssignment);
export type InviteStaffInput = z.infer<typeof InviteStaff>;
export type StaffAssignmentInput = z.infer<typeof StaffAssignment>;
export const SchoolInput = z.object({ name: z.string().trim().min(1).max(160),
  slug: z.string().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), address: z.string().trim().min(1).max(240) }).strict();
export const FacilityInput = z.object({ schoolId: z.uuid(), templateId: z.uuid(),
  name: z.string().trim().min(1).max(160), slug: SchoolInput.shape.slug, address: SchoolInput.shape.address }).strict();
export const StaffSessionResponse = z.object({ user: z.object({ userId: z.uuid(), role: z.enum(["operator", "school_admin"]) }) });
export const SchoolRecord = z.object({ id: z.uuid(), name: z.string(), slug: z.string(), address: z.string() });
export const StaffListResponse = z.object({ items: z.array(z.object({ id: z.uuid(), email: z.string(), name: z.string(),
  role: z.enum(["operator", "school_admin"]), schoolId: z.uuid().nullable(), disabledAt: z.string().nullable(), hasPassword: z.boolean() })), schools: z.array(SchoolRecord) });
export const OnboardingResponse = z.object({ schools: z.array(SchoolRecord), facilities: z.array(z.object({
  id: z.uuid(), name: z.string(), schoolId: z.uuid(), disabledAt: z.string().nullable() })) });
