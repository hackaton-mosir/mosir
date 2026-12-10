import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Testy integracyjne i scenariusze HTTP: prawdziwy Postgres (baza mosir_test).
// Pliki po kolei, bo dzielą jedną bazę i czyszczą ją TRUNCATE przed każdym plikiem.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    include: ["tests/integration/**/*.int.test.ts", "tests/http/**/*.http.test.ts"],
    setupFiles: ["tests/setup/next-runtime.ts"],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 30_000,
    env: {
      TZ: "Pacific/Kiritimati",
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? "postgres://mosir:mosir@localhost:5433/mosir_test",
      DEV_MODULES: "1",
    },
  },
});
