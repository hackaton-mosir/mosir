import type { Ctx } from "@/src/core/ctx";
import { getEnv } from "@/src/core/env";
import { getMailTransport } from "./providers";
import { renderStaffMail } from "./templates";

export async function sendStaffMail(ctx: Ctx, email: string, token: string, id: string, purpose: "invite" | "reset") {
  const category = purpose === "invite" ? "staff_invite" : "staff_password_reset";
  const url = `${getEnv().APP_URL.replace(/\/$/, "")}/panel/haslo/${encodeURIComponent(token)}`;
  await getMailTransport().send(ctx.tx, { to: email, ...renderStaffMail(category, url), sentAt: ctx.now,
    category, idempotencyKey: `${category}:${id}` });
}
