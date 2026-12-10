import "server-only";
import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { bootstrap } from "@/src/composition";
import { db } from "@/src/core/db";
import { loadCatalog, type Catalog } from "@/src/server/catalog";

const CATALOG_TAG = "facility-catalog";
/** Bounds staleness for writes made outside the app (CLI seed/migrations); in-app writes call revalidateCatalog. */
const CATALOG_LIFE = { stale: 300, revalidate: 300, expire: 3600 } as const;

/** Shared across function instances (Vercel Runtime Cache). Display-only data; slots stay live. */
export async function facilityCatalog(): Promise<Catalog> {
  "use cache: remote";
  cacheTag(CATALOG_TAG);
  cacheLife(CATALOG_LIFE);
  bootstrap();
  return loadCatalog(db);
}

/** Call after a committed write to plans, settings or schools; the next read blocks on fresh data. */
export function revalidateCatalog(): void {
  revalidateTag(CATALOG_TAG, { expire: 0 });
}
