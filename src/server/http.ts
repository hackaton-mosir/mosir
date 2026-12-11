import { z } from "zod";
import { bootstrap } from "@/src/composition";
import { now, wallNowMs } from "@/src/core/clock";
import { getEnv } from "@/src/core/env";
import { withCtx, type Ctx } from "@/src/core/ctx";
import { DomainError, mapPgError } from "@/src/core/errors";
import { newId } from "@/src/core/ids";
import { logger } from "@/src/core/logger";
import { ERROR_STATUS, formatErrorMessage } from "@/src/contracts/errors";
import { readSession, requireStaff, resolveStaffSession, type Session } from "./session";
import { can, type Permission } from "./authz";

export type Auth = "public" | "manage-token" | "staff" | "operator" | "dev" | { permission: Permission };
export type RouteParams = Record<string, string>;
export type RequestEnv<Q = unknown> = {
  request: Request; req: Request; params: RouteParams; query: Q;
  session: Session | null; correlationId: string; rawBody?: string;
};
export type RouteEnv<Q = unknown> = Ctx & RequestEnv<Q>;
type RouteInput<B, Q, R extends boolean> = B extends undefined ? R extends true ? string : Q : B;
type RouteOptions<B, Q, T extends boolean, R extends boolean> = {
  auth: Auth; body?: z.ZodType<B>; query?: z.ZodType<Q>; rawBody?: R;
  /** Clock/reset orchestrate their own transactions and must not hold an outer transaction. */
  transaction?: T;
  handler: (input: RouteInput<B, Q, R>, env: T extends false ? RequestEnv<Q> : RouteEnv<Q>) => unknown | Promise<unknown>;
};
type NextContext = { params: Promise<Record<string, string | string[]>> };

export async function json(data: unknown, status = 200): Promise<Response> {
  if (status === 204 || status === 304) return new Response(null, { status });
  return Response.json({ ...(data as object), serverNow: (await now()).toISOString() }, { status });
}
const limits = new Map<string, { count: number; until: number }>();
/** Wall time, fixed window. Caller includes operation and client IP in key. */
export function rateLimit(key: string, limit: number, windowMs: number): void {
  if (!(limit > 0) || !(windowMs > 0)) throw new RangeError("Invalid rate limit");
  const wall = wallNowMs();
  if (limits.size > 10_000) for (const [entry, value] of limits) if (value.until <= wall) limits.delete(entry);
  const bucket = limits.get(key);
  if (!bucket || bucket.until <= wall) { limits.set(key, { count: 1, until: wall + windowMs }); return; }
  if (bucket.count >= limit) throw new DomainError("rate_limited");
  bucket.count++;
}
/** A mutation comes from our own pages: its Origin is the request's origin or the public APP_URL (they differ behind a port mapping or proxy). */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return process.env.NODE_ENV === "test";
  return origin === new URL(req.url).origin || origin === new URL(getEnv().APP_URL).origin;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}
function correlation(req: Request): string {
  const value = req.headers.get("x-correlation-id");
  return value && /^[\w.:\-]{1,128}$/.test(value) ? value : newId();
}
export async function withRequestCtx<T>(req: Request, fn: (ctx: Ctx) => Promise<T>): Promise<T> {
  bootstrap();
  const session = readSession(req) ? await requireStaff(req) : null;
  return withCtx({ actor: session ? { kind: "staff", id: session.userId } : { kind: "customer" }, correlationId: correlation(req) }, fn);
}
function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new DomainError("validation_failed", z.flattenError(result.error));
  return result.data;
}
function errorParams(details: unknown): Record<string, string | number> {
  if (!details || typeof details !== "object") return {};
  return Object.fromEntries(Object.entries(details).filter(([, value]) => typeof value === "string" || typeof value === "number"));
}

/** RouteContext<'/api/.../[id]'> is structurally compatible; params must be awaited in Next 16. */
export function route<B = undefined, Q = undefined, T extends boolean = true, R extends boolean = false>(options: RouteOptions<B, Q, T, R>) {
  return async (req: Request, next?: NextContext): Promise<Response> => {
    const correlationId = correlation(req);
    let response: Response;
    try {
      if (options.auth === "dev" && process.env.DEV_MODULES !== "1") throw new DomainError("not_found");
      bootstrap();
      const session = options.auth === "operator" ? await requireStaff(req, ["operator"])
        : options.auth === "staff" || typeof options.auth === "object" ? await requireStaff(req)
          : await resolveStaffSession(readSession(req));
      if (typeof options.auth === "object" && session && !can({ id: session.userId, ...session }, options.auth.permission)) throw new DomainError("forbidden");
      // SameSite cookies plus an origin check protect cookie-authenticated mutations.
      if (session && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !isSameOrigin(req)) throw new DomainError("forbidden");
      rateLimit(`${new URL(req.url).pathname}:${clientIp(req)}`, 120, 60_000);
      const pathParams = await next?.params ?? {};
      if (Object.values(pathParams).some(Array.isArray)) throw new DomainError("validation_failed");
      const params = pathParams as RouteParams;
      if (options.auth === "manage-token" && !params.token) throw new DomainError("not_found");
      const queryValue = Object.fromEntries(new URL(req.url).searchParams);
      const query = options.query ? validate(options.query, queryValue) : queryValue as Q;
      let rawBody: string | undefined;
      let input: unknown = options.query ? query : undefined;
      if (options.rawBody) { rawBody = await req.text(); input = rawBody; }
      if (options.body) {
        let body: unknown;
        try {
          const text = rawBody ?? await req.text();
          body = text.trim() ? JSON.parse(text) : {};
        }
        catch { throw new DomainError("validation_failed", { formErrors: ["Nieprawidłowy JSON."], fieldErrors: {} }); }
        input = validate(options.body, body);
      }
      const fields: RequestEnv<Q> = { request: req, req, params, query, session, correlationId, rawBody };
      const invoke = (env: RequestEnv<Q> | RouteEnv<Q>) => options.handler(input as RouteInput<B, Q, R>, env as T extends false ? RequestEnv<Q> : RouteEnv<Q>);
      const result = options.transaction === false ? await invoke(fields) : await withCtx({
        actor: session ? { kind: "staff", id: session.userId } : { kind: "customer" }, correlationId,
      }, (ctx) => Promise.resolve(invoke({ ...ctx, ...fields })));
      response = result instanceof Response ? result : await json(result ?? {});
    } catch (original) {
      const error = mapPgError(original);
      if (error instanceof DomainError) response = await json({
        error: error.code, message: formatErrorMessage(error.code, errorParams(error.details)),
        ...(error.details === undefined ? {} : { details: error.details }),
      }, ERROR_STATUS[error.code]);
      else {
        const errorId = newId();
        logger.error("HTTP request failed", { errorId, correlationId, error });
        response = await json({ error: "internal_error", message: formatErrorMessage("internal_error", { errorId }), errorId }, 500);
      }
    }
    response.headers.set("x-correlation-id", correlationId);
    response.headers.set("cache-control", "no-store");
    return response;
  };
}
