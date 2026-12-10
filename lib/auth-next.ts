/** Shared by the browser form and server; return only normalized, local panel paths. */
export function sanitizeNext(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048 || /[\\\s\u0000-\u001f\u007f]/.test(value)) return "/panel";
  let decoded: string;
  try { decoded = decodeURIComponent(value); } catch { return "/panel"; }
  if (decoded.includes("//") || /[\\:\s\u0000-\u001f\u007f]/.test(decoded)) return "/panel";
  if (!/^\/(panel|dyspozytor)(?:\/|\?|#|$)/.test(decoded)) return "/panel";
  const parsed = new URL(value, "https://local.invalid");
  // Normalization must not escape the allowed area, or loop through the login page.
  if (!/^\/(panel|dyspozytor)(?:\/|$)/.test(parsed.pathname) || /^\/panel\/logowanie(?:\/|$)/.test(parsed.pathname)) return "/panel";
  return parsed.pathname + parsed.search + parsed.hash;
}
