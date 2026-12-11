import { parseArgs } from "node:util";
import { eq } from "drizzle-orm";
import { withCtx } from "@/src/core/ctx";
import { closeDb, db } from "@/src/core/db";
import { getEnv } from "@/src/core/env";
import { school } from "@/src/db/schema";
import { InviteStaff } from "@/src/contracts/staff";
import { inviteStaff } from "@/src/server/staff-accounts";

async function main() {
  const { values } = parseArgs({ options: { email: { type: "string" }, role: { type: "string" }, school: { type: "string" }, name: { type: "string" } } });
  const [owner] = values.school ? await db.select().from(school).where(eq(school.slug, values.school)) : [];
  if (values.school && !owner) throw new Error("Nie znaleziono szkoły o podanym identyfikatorze.");
  const parsed = InviteStaff.safeParse({ email: values.email, name: values.name ?? values.email, role: values.role, schoolId: owner?.id ?? null });
  if (!parsed.success) throw new Error("Użycie: npm run staff:create -- --email adres --role operator|school_admin [--school slug] [--name nazwa]. Administrator szkoły wymaga --school; operator nie może mieć szkoły.");
  const issued = await withCtx({}, ctx => inviteStaff(ctx, parsed.data, { sendMail: false }));
  process.stdout.write(`${getEnv().APP_URL.replace(/\/$/, "")}/panel/haslo/${issued.token}\n`);
}
main().catch(() => { process.stderr.write("Nie udało się utworzyć konta. Sprawdź argumenty (e-mail, rola, szkoła), połączenie z bazą i czy konto już istnieje.\n"); process.exitCode = 1; }).finally(closeDb);
