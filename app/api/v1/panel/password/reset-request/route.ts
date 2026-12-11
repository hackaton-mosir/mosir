import { StaffEmail } from "@/src/contracts/staff";
import { z } from "zod";
import { route } from "@/src/server/http";
import { requestStaffReset } from "@/src/server/staff-accounts";
export const POST = route({ auth: "public", body: z.object({ email: StaffEmail }).strict(), handler: async ({ email }, ctx) => {
  await requestStaffReset(ctx, email);
  return { message: "Jeśli konto jest aktywne, otrzymasz wiadomość z linkiem do zmiany hasła." };
} });
