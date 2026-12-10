import { ERROR_MESSAGES, ERROR_STATUS, type ErrorCode, type ErrorStatus } from "@/src/contracts/errors";

export class DomainError extends Error {
  readonly status: ErrorStatus;
  constructor(readonly code: ErrorCode, readonly details?: unknown) {
    super(ERROR_MESSAGES[code]);
    this.name = "DomainError";
    this.status = ERROR_STATUS[code];
  }
}

export function pgCode(error: unknown): { code: string; constraint?: string } | undefined {
  const visited = new Set<unknown>();
  while (error && typeof error === "object" && !visited.has(error)) {
    visited.add(error);
    const item = error as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (typeof item.code === "string" && /^[0-9A-Z]{5}$/.test(item.code)) {
      return { code: item.code, ...(typeof item.constraint === "string" ? { constraint: item.constraint } : {}) };
    }
    error = item.cause;
  }
}

/** Use at application boundaries; unknown errors retain their original cause. */
export function mapPgError(error: unknown): unknown {
  return pgCode(error)?.code === "23P01" ? new DomainError("slot_taken") : error;
}
