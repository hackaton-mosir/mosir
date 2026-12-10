import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

/** Node-only. Base plans that facility plans can `extends`; read from `<plans>/templates/*.yaml`. */
export function plansDirectory(): string {
  return process.env.PLANS_DIR ?? resolve(process.cwd(), "plans");
}

export function readPlanTemplates(directory = plansDirectory()): Record<string, string> {
  const templatesDirectory = resolve(directory, "templates");
  const templates: Record<string, string> = {};
  for (const file of readdirSync(templatesDirectory).filter((name) => name.endsWith(".yaml")).sort()) {
    templates[file.slice(0, -5)] = readFileSync(resolve(templatesDirectory, file), "utf8");
  }
  return templates;
}
