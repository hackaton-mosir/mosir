/** Architecture boundaries from docs/plan-implementacji.md, section 3. */
const moduleGraph = {
  pricing: [],
  reports: ["plans"],
  calendar: [],
  settings: [],
  dsl: [],
  secrets: [],
  webhooks: ["dsl"],
  plans: ["settings", "dsl"],
  booking: ["pricing", "calendar", "settings", "plans"],
  payments: ["plans"],
  access: ["plans", "settings"],
  notify: ["booking", "payments", "access", "plans", "dsl"],
  incidents: ["booking"],
  dispatch: ["booking", "access", "plans"],
};

module.exports = {
  forbidden: [
    {
      name: "core-does-not-depend-on-application", severity: "error",
      from: { path: "^src/core/" },
      to: { path: "^(src/(modules|server)/|app/)" },
    },
    ...Object.entries(moduleGraph).map(([name, dependencies]) => ({
      name: `${name}-uses-only-public-downstream-modules`, severity: "error",
      from: { path: `^src/modules/${name}/` },
      to: {
        path: "^src/modules/",
        pathNot: `^src/modules/(?:${name}/|(?:${dependencies.length ? dependencies.join("|") : "(?!)"})/index\\.ts$)`,
      },
    })),
    {
      name: "domain-is-independent-of-infrastructure", severity: "error",
      from: { path: "^src/modules/[^/]+/domain/" },
      to: {
        path: "(^src/modules/[^/]+/(app/|db\\.ts$)|^src/core/(db|ctx)\\.ts$|(^|/)(drizzle-orm|pg)(/|$))",
      },
    },
    {
      name: "browser-code-cannot-import-server", severity: "error",
      from: { path: "^(components|lib)/", pathNot: "^lib/portal/(index|actions)\\.ts$" },
      to: { path: "^src/", pathNot: "^src/contracts/" },
    },
    {
      name: "portal-server-entrypoints-only-use-portal-adapter", severity: "error",
      from: { path: "^lib/portal/(index|actions)\\.ts$" },
      to: { path: "^src/", pathNot: "^(src/contracts/|src/server/portal\\.ts$)" },
    },
    {
      name: "routes-use-module-public-api", severity: "error",
      from: { path: "^app/" },
      to: { path: "^src/modules/[^/]+/(db\\.ts$|domain/)" },
    },
    {
      name: "no-circular-in-src", severity: "error",
      from: { path: "^src/" }, to: { path: "^src/", circular: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(^|/)(node_modules|\\.next)/" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default"],
      mainFields: ["types", "module", "main"],
    },
  },
};
