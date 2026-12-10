import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { loadPlan } from "./loader";
import type { FacilityModel, PlanError } from "./types";

export class DemoPlanError extends Error {
  constructor(public readonly file: string, public readonly errors: PlanError[]) {
    super(`Nieprawidłowy plan ${file}: ${errors.map((error) => `${error.file ?? file}:${error.line}:${error.column} ${error.message}`).join("; ")}`);
    this.name = "DemoPlanError";
  }
}

/**
 * Node-only seed boundary. Plans are read from `<repo>/plans`. The path is built from cwd at
 * runtime, because `new URL("../../../plans/", import.meta.url)` makes Turbopack try to resolve
 * the directory as a module and break `next build`. npm scripts, Vitest and Docker all run from
 * the repo root; PLANS_DIR overrides it.
 */
export function loadDemoPlans(plansDirectory = process.env.PLANS_DIR ?? resolve(process.cwd(), "plans")): Record<string, FacilityModel> {
  const templatesDirectory = resolve(plansDirectory, "templates");
  const demoDirectory = resolve(plansDirectory, "demo");
  const templates: Record<string, string> = {};
  for (const file of readdirSync(templatesDirectory).filter((file) => file.endsWith(".yaml")).sort()) {
    templates[file.slice(0, -5)] = readFileSync(resolve(templatesDirectory, file), "utf8");
  }
  const models: Record<string, FacilityModel> = {};
  for (const file of readdirSync(demoDirectory).filter((file) => file.endsWith(".yaml")).sort()) {
    const result = loadPlan(readFileSync(resolve(demoDirectory, file), "utf8"), { templates });
    if (!result.ok) throw new DemoPlanError(file, result.errors);
    if (Object.hasOwn(models, result.model.slug)) throw new Error(`Powtórzony slug obiektu: ${result.model.slug}`);
    models[result.model.slug] = result.model;
  }
  return models;
}
