import { expect, it } from "vitest";
import { sanitizeNext } from "./auth-next";

it.each(["/panel", "/panel/obiekt?tab=plan", "/dyspozytor", "/dyspozytor?status=open"])("preserves allowed local paths: %s", (path) => {
  expect(sanitizeNext(path)).toBe(path);
});
it.each([undefined, null, "", "https://evil.test/panel", "//evil.test/panel", "/panel//evil.test", "/panelish", "/dyspozytor-evil",
  "/panel/../../evil", "/panel/../evil", "/panel/\\evil", "/panel/%2f%2fevil.test", "/panel/%5cevil", "/panel/%0d%0aLocation:evil",
  "/panel/%", "/panel/logowanie?next=/panel", "javascript:alert(1)", "/panel/\nevil", " panel", "/panel/https://evil.test"])("rejects unsafe destinations: %s", (path) => {
  expect(sanitizeNext(path)).toBe("/panel");
});
