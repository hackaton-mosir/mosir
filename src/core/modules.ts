import { registerEventHandler, type EventHandler } from "./events";
import { registerJobHandler, type JobHandler } from "./jobs";
import type { EventType } from "@/src/contracts/events";

// A registry accepts handlers with narrower payloads; the owning module validates job input.
type RegisteredJobHandler = { handle(...args: Parameters<JobHandler>): Promise<void> }["handle"];
export type ModuleRegistration = {
  name: string;
  events?: { [K in EventType]?: EventHandler<K> | readonly EventHandler<K>[] };
  jobs?: Record<string, RegisteredJobHandler>;
};

const modules = new Map<string, { definition: ModuleRegistration; dispose?: () => void }>();
let installed = false;

function install(definition: ModuleRegistration): () => void {
  const disposers: (() => void)[] = [];
  try {
    for (const type of Object.keys(definition.events ?? {}) as EventType[]) {
      const registered = definition.events![type]!;
      for (const handler of Array.isArray(registered) ? registered : [registered]) disposers.push(registerEventHandler(type, handler as EventHandler));
    }
    for (const [type, handler] of Object.entries(definition.jobs ?? {})) disposers.push(registerJobHandler(type, handler));
  } catch (error) { for (const dispose of disposers.reverse()) dispose(); throw error; }
  return () => { for (const dispose of disposers.reverse()) dispose(); };
}

/**
 * Registration order is handler order for events handled by several modules.
 * Registering a module name again replaces its handlers: `next dev` re-evaluates a changed
 * module and composition.ts while this registry survives, so a duplicate name means a reload.
 */
export function registerModule(definition: ModuleRegistration): () => void {
  const existing = modules.get(definition.name);
  if (existing) {
    if (existing.definition === definition) return () => {};
    existing.dispose?.();
    modules.delete(definition.name);
  }
  const record = { definition, dispose: installed ? install(definition) : undefined };
  modules.set(definition.name, record);
  return () => { record.dispose?.(); modules.delete(definition.name); };
}

export function installModules(): void {
  if (installed) return;
  try {
    for (const record of modules.values()) record.dispose = install(record.definition);
    installed = true;
  } catch (error) {
    for (const record of modules.values()) { record.dispose?.(); record.dispose = undefined; }
    throw error;
  }
}
