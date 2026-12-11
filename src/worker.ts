import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { withCtx } from "./core/ctx";
import { ensureEventLogRetention } from "./modules/dispatch";
import { bootstrap } from "./composition";
import { now } from "./core/clock";
import { closeDb } from "./core/db";
import { runDueJobs } from "./core/jobs";
import { logger } from "./core/logger";

export async function runWorker(signal?: AbortSignal): Promise<void> {
  bootstrap();
  while (!signal?.aborted) {
    try {
      await withCtx({}, ensureEventLogRetention);
      await runDueJobs(await now());
    }
    catch (error) { logger.error("Worker iteration failed", { error }); }
    try { await sleep(1000, undefined, { signal }); }
    catch (error) { if (!signal?.aborted) throw error; }
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const controller = new AbortController();
  process.once("SIGINT", () => controller.abort());
  process.once("SIGTERM", () => controller.abort());
  runWorker(controller.signal).catch((error: unknown) => {
    logger.error("Worker failed", { error }); process.exitCode = 1;
  }).finally(closeDb);
}
