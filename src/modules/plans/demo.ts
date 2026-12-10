import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import type { FacilityCard, FacilitySeed } from "./types";
import { loadPlan } from "./loader";
import type { FacilityModel, PlanError } from "./types";

export class DemoPlanError extends Error {
  constructor(public readonly file: string, public readonly errors: PlanError[]) {
    super(`Nieprawidłowy plan ${file}: ${errors.map((error) => `${error.file ?? file}:${error.line}:${error.column} ${error.message}`).join("; ")}`);
    this.name = "DemoPlanError";
  }
}

/**
 * Plans live in `<repo>/plans`. The path is built from cwd at runtime, because
 * `new URL("../../../plans/", import.meta.url)` makes Turbopack resolve the directory as a module
 * and break `next build`. npm scripts, Vitest and Docker all run from the repo root; PLANS_DIR overrides it.
 */
export function plansDirectory(): string {
  return process.env.PLANS_DIR ?? resolve(process.cwd(), "plans");
}

export type DemoCms = Record<string, { card: FacilityCard } & FacilitySeed>;
/** CMS data of the demo facilities (cards, device telemetry, initial setting values). */
export function readDemoCms(directory = plansDirectory()): DemoCms {
  return parse(readFileSync(resolve(directory, "demo", "cms.yaml"), "utf8")) as DemoCms;
}

/** Node-only seed boundary: every `plans/demo/<slug>.yaml` compiled with its card from `cms.yaml`. */
export function loadDemoPlans(directory = plansDirectory()): Record<string, FacilityModel> {
  const demoDirectory = resolve(directory, "demo");
  const cms = readDemoCms(directory);
  const models: Record<string, FacilityModel> = {};
  for (const file of readdirSync(demoDirectory).filter((file) => file.endsWith(".yaml") && file !== "cms.yaml").sort()) {
    const slug = file.slice(0, -".yaml".length);
    const entry = cms[slug];
    if (!entry) throw new Error(`Brak karty obiektu ${slug} w plans/demo/cms.yaml`);
    const result = loadPlan(readFileSync(resolve(demoDirectory, file), "utf8"), { card: entry.card, seed: entry });
    if (!result.ok) throw new DemoPlanError(file, result.errors);
    models[slug] = result.model;
  }
  return models;
}
