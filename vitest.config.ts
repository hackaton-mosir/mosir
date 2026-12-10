import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Testy jednostkowe: bez bazy. Strefa UTC+14 wysypie każde niejawne użycie
// strefy procesu (new Date('2026-12-15'), getHours()), zanim zrobi to komputer jury.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["**/*.test.ts"],
    exclude: ["node_modules/**", ".next/**", "tests/integration/**", "tests/http/**", "tests/e2e/**"],
    env: { TZ: "Pacific/Kiritimati" },
  },
});
