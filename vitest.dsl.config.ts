import { defineConfig, mergeConfig } from "vitest/config";
import integration from "./vitest.int.config";

// Pokrycie integracji DSL: kompilator, most do modelu obiektu, edytor i publikacja planu.
// Testy jednostkowe DSL + integracyjne/HTTP na prawdziwym Postgresie; próg 100%.
export default mergeConfig(integration, defineConfig({
  test: {
    include: [
      "src/modules/dsl/**/*.test.ts",
      "src/modules/plans/**/*.test.ts",
      "tests/integration/**/*.int.test.ts",
      "tests/http/**/*.http.test.ts",
    ],
    // Pomiar czasu resetu nie ma sensu pod instrumentacją pokrycia.
    exclude: ["tests/integration/dev.int.test.ts"],
    coverage: {
      provider: "v8",
      include: [
        "src/modules/dsl/**/*.ts",
        "src/modules/plans/**/*.ts",
        "src/server/panel-plan.ts",
      ],
      // Bez kodu wykonywalnego: same typy, reeksporty i dane testowe.
      exclude: ["**/*.test.ts", "**/index.ts", "src/modules/plans/fixture.ts", "src/modules/dsl/model.ts", "src/modules/plans/types.ts"],
      reporter: ["text", "json"],
      reportsDirectory: "coverage/dsl",
      thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 },
    },
  },
}));
