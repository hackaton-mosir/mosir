import { z } from "zod";
import { IdSchema, ServerTimeShape } from "@/src/contracts/api";
import { ERROR_MESSAGES, type ErrorCode } from "@/src/contracts/errors";

// Supplemental endpoints agreed with the panel backend; not yet in contracts/api.
export const AccountsResponseSchema = z.object({
  ...ServerTimeShape,
  accounts: z.array(
    z.object({
      id: IdSchema,
      name: z.string(),
      role: z.enum(["operator", "school_admin"]),
      schoolName: z.string().optional(),
    }),
  ),
});
export const PanelFacilitiesResponseSchema = z.object({
  ...ServerTimeShape,
  items: z.array(
    z.object({
      id: IdSchema,
      slug: IdSchema,
      name: z.string(),
      type: z.enum(["orlik", "sala", "basen"]),
      schoolName: z.string(),
    }),
  ),
});

export type FieldErrors = Record<string, string[]>;

/** Accept Zod issues, flatten().fieldErrors, and nested format() errors. */
export function extractFieldErrors(details: unknown): FieldErrors {
  const result: FieldErrors = {};
  function add(path: string, messages: unknown) {
    const values = Array.isArray(messages)
      ? messages.filter((v): v is string => typeof v === "string")
      : typeof messages === "string"
        ? [messages]
        : [];
    if (values.length) {
      const key = path.replace(/^value(?:\.|$)/, "") || "value";
      const existing = Object.hasOwn(result, key) ? result[key] : [];
      Object.defineProperty(result, key, {
        value: [...existing, ...values],
        enumerable: true,
        configurable: true,
      });
    }
  }
  function visit(value: unknown, path = "") {
    if (Array.isArray(value)) {
      if (value.every((item) => typeof item === "string")) add(path, value);
      else
        value.forEach((issue) => {
          if (
            issue &&
            typeof issue === "object" &&
            "path" in issue &&
            "message" in issue &&
            Array.isArray(issue.path)
          )
            add(issue.path.join("."), issue.message);
        });
    } else if (value && typeof value === "object") {
      for (const [key, nested] of Object.entries(value)) {
        if (["fieldErrors", "issues", "errors"].includes(key))
          visit(nested, path);
        else if (["formErrors", "_errors"].includes(key)) add(path, nested);
        else visit(nested, path ? `${path}.${key}` : key);
      }
    } else add(path, value);
  }
  visit(details);
  return result;
}

export class PanelApiError extends Error {
  readonly fieldErrors: FieldErrors;
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "PanelApiError";
    this.fieldErrors = extractFieldErrors(details);
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof PanelApiError
    ? error.message
    : "Nie udało się połączyć z serwerem. Spróbuj ponownie.";
}

async function response(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type"))
    headers.set("Content-Type", "application/json");
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: "same-origin",
    cache: "no-store",
    headers,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    const code = typeof body?.error === "string" ? body.error : "http_error";
    const fallback = Object.hasOwn(ERROR_MESSAGES, code)
      ? ERROR_MESSAGES[code as ErrorCode]
      : "Nie udało się pobrać danych. Spróbuj ponownie.";
    // The conflict instruction is fixed so a stale edit is never silently retried.
    const message =
      code === "setting_version_conflict"
        ? ERROR_MESSAGES.setting_version_conflict
        : typeof body?.message === "string"
          ? body.message
          : fallback;
    throw new PanelApiError(code, message, res.status, body?.details);
  }
  return res;
}

export async function api<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  const res = await response(path, init);
  const body: unknown = await res.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success)
    throw new PanelApiError(
      "invalid_response",
      "Serwer zwrócił dane w nieoczekiwanym formacie. Spróbuj ponownie.",
      res.status,
    );
  return parsed.data;
}

/** Session and command endpoints may return 204. No response body is assumed. */
export async function command(
  path: string,
  method: "POST" | "DELETE",
  body?: unknown,
): Promise<void> {
  await response(path, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

export const facilityPath = (id: string) =>
  `/panel/facilities/${encodeURIComponent(id)}`;
export const facilityHref = (id: string) =>
  `/panel/obiekty/${encodeURIComponent(id)}`;
