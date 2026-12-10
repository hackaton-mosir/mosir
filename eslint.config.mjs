import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const localDateMethods = /^(get|set)(Year|FullYear|Month|Date|Day|Hours|Minutes|Seconds|Milliseconds|TimezoneOffset)$/;
const timeRestrictions = [
  {
    selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    message: "Use the business clock (ctx.now), or the wall clock in an approved adapter.",
  },
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    message: "Pass an explicit instant; business time comes from ctx.now.",
  },
  {
    selector: `CallExpression[callee.property.name=${localDateMethods}]`,
    message: "Use src/core/time.ts for Europe/Warsaw calendar operations.",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "no-restricted-syntax": ["error", ...timeRestrictions],
      "no-console": "error",
      "@typescript-eslint/no-explicit-any": "error",
      "max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: [
      "src/core/{time,clock,logger,jobs}.ts",
      "src/**/signature*.ts", "src/**/signatures/**/*.ts",
      "lib/format.ts", "**/*.client.tsx", "components/**", "lib/mock/**", "lib/portal/**",
      "app/makiety/**", "scripts/**", "**/*.test.ts", "**/*.test.tsx", "**/*.spec.ts",
      // Existing portal mock: creates a browser countdown deadline, not business time.
      "app/(portal)/r/[[]token]/page.tsx",
    ],
    rules: { "no-restricted-syntax": "off" },
  },
  {
    files: ["src/core/logger.ts"],
    rules: { "no-console": "off" },
  },
  {
    files: ["scripts/**"],
    rules: { "no-console": "warn" },
  },
  {
    files: ["components/ui/**", "lib/mock/**"],
    rules: { "max-lines": "off" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "public/vendor/maplibre-gl-worker-*.mjs",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
