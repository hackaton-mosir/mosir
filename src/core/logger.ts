const emailPattern = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const privateKey = /pin|password|secret|token|authorization|cookie|database.?url/i;
export function maskEmails(value: string): string { return value.replace(emailPattern, "[email]"); }

export function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === "string") return maskEmails(value);
  if (!value || typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return { name: value.name, message: maskEmails(value.message) };
  if (Array.isArray(value)) return value.map((item) => redact(item, seen));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, privateKey.test(key) ? "[redacted]" : redact(item, seen)]));
}

export function log(level: "info" | "warn" | "error", message: string, fields: Record<string, unknown> = {}): void {
  process.stdout.write(JSON.stringify(redact({ ...fields, level, message })) + "\n");
}
export const logger = {
  info: (message: string, fields?: Record<string, unknown>) => log("info", message, fields),
  warn: (message: string, fields?: Record<string, unknown>) => log("warn", message, fields),
  error: (message: string, fields?: Record<string, unknown>) => log("error", message, fields),
};
