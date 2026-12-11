import { z } from "zod";

const secret = z.string().min(32);
const envSchema = z.object({
  DATABASE_URL: z.url().refine((value) => /^postgres(ql)?:/.test(value), "Expected a Postgres URL"),
  APP_URL: z.url(),
  /** Address this app answers on from its own processes (mock gateway webhooks); defaults to APP_URL. */
  INTERNAL_APP_URL: z.url().optional(),
  /** Per-process pool size; keep small behind the Supabase pooler on serverless. */
  DATABASE_POOL_MAX: z.string().regex(/^\d+$/).refine((value) => Number(value) >= 1 && Number(value) <= 50, "Expected 1-50").default("10"),
  /** Audit event retention in elapsed days; default preserves a full pilot year. */
  EVENT_LOG_RETENTION_DAYS: z.string().regex(/^[1-9]\d*$/).refine(value => Number.isSafeInteger(Number(value)) && Number(value) <= 36500, "Expected 1-36500 days").default("400"),
  DEV_MODULES: z.enum(["0", "1"]).default("0"),
  SESSION_SECRET: secret,
  SESSION_SECRET_PREVIOUS: secret.optional(),
  PIN_SECRET_V1: secret,
  LOCK_CHANNEL_SECRET: secret,
  PIN_LOOKUP_SECRET: secret,
  TOKEN_PEPPER: secret,
  MOCK_GATEWAY_SECRET: secret,
  /** Encrypts facility secrets (`secrets.*` in plans). Optional: without it the key is derived from TOKEN_PEPPER. */
  SECRETS_KEY: secret.optional(),
  /** Resend web API key; without it mail stays in the dev inbox (/dev/poczta). Empty counts as missing. */
  RESEND_API_KEY: z.string().optional().transform((value) => value?.trim() || undefined),
  /** Sender; `onboarding@resend.dev` works without a verified domain (delivers only to the account owner). */
  MAIL_FROM: z.string().min(3).default("Sport po dzwonku <onboarding@resend.dev>"),
  MAIL_REPLY_TO: z.string().optional().transform((value) => value?.trim() || undefined),
});
export type Env = z.infer<typeof envSchema>;
const secretKeys = ["SESSION_SECRET", "PIN_SECRET_V1", "LOCK_CHANNEL_SECRET", "PIN_LOOKUP_SECRET", "TOKEN_PEPPER", "MOCK_GATEWAY_SECRET"] as const;

/** No fallback credentials or secrets unless the demo flag is explicitly enabled. */
export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  const values = { ...source };
  if (values.DEV_MODULES === "1") {
    values.DATABASE_URL ??= "postgres://mosir:mosir@localhost:5433/mosir";
    values.APP_URL ??= "http://localhost:3000";
    for (const key of secretKeys) values[key] ??= `demo-only-${key.toLowerCase()}-change-before-deploy-0000`;
  }
  return envSchema.parse(values);
}

export function getEnv(): Env { return parseEnv(); }
/** Lazy to permit build-time imports without connecting to a runtime database. */
export const env = new Proxy({} as Env, {
  get: (_target, key: keyof Env) => getEnv()[key],
});
