import { bookingModule } from "@/src/modules/booking";
import { calendarModule, setCalendarPricing } from "@/src/modules/calendar";
import { quoteFor } from "@/src/modules/pricing";
import { getEnv } from "@/src/core/env";
import { registerEventHandler, type EventHandler } from "@/src/core/events";
import { registerJobHandler, type JobHandler } from "@/src/core/jobs";
import type { EventType } from "@/src/contracts/events";
import { paymentsModule } from "@/src/modules/payments";
import { accessModule } from "@/src/modules/access";
import { notifyModule } from "@/src/modules/notify";

// A registry accepts handlers with narrower payloads; the owning module validates job input.
type RegisteredJobHandler = { handle(...args: Parameters<JobHandler>): Promise<void> }["handle"];
export type ModuleRegistration = {
  name: string;
  events?: { [K in EventType]?: EventHandler<K> | readonly EventHandler<K>[] };
  jobs?: Record<string, RegisteredJobHandler>;
};
const modules = new Map<string, { definition: ModuleRegistration; dispose?: () => void }>();
let bootstrapped = false;
registerModule(paymentsModule);
registerModule(accessModule);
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
/** Register each module on one line; event arrays retain their declared order. */
export function registerModule(definition: ModuleRegistration): () => void {
  const existing = modules.get(definition.name);
  if (existing) {
    if (existing.definition === definition) return () => {};
    throw new Error(`Module already registered: ${definition.name}`);
  }
  const record = { definition, dispose: bootstrapped ? install(definition) : undefined };
  modules.set(definition.name, record);
  return () => { record.dispose?.(); modules.delete(definition.name); };
}
registerModule(notifyModule);
/** Call in the HTTP adapter and worker. Does not open a database connection. */
export function bootstrap(): void {
  if (bootstrapped) return;
  getEnv();
  try {
    // Module owners append imports and registerModule(moduleRegistration) lines here.
    for (const record of modules.values()) record.dispose = install(record.definition);
    bootstrapped = true;
  } catch (error) {
    for (const record of modules.values()) { record.dispose?.(); record.dispose = undefined; }
    throw error;
  }
}

setCalendarPricing((model, values, period) => { const result = quoteFor(model, values, period); return "amount" in result ? result.amount : null; });
registerModule(calendarModule);
registerModule(bookingModule);
