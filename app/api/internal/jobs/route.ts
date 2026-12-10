import { timingSafeEqual, createHash } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { bootstrap } from "@/src/composition";
import { poolConfig } from "@/src/core/db-config";
import { now, wallNowMs } from "@/src/core/clock";
import { runDueJobs } from "@/src/core/jobs";
import * as schema from "@/src/db/schema";

export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.WORKER_SECRET;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  if (!secret || !timingSafeEqual(digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${secret}`))) {
    return new Response(null, { status: 401 });
  }
  const url = process.env.WORKER_DATABASE_URL;
  if (!url) throw new Error("Missing WORKER_DATABASE_URL");
  bootstrap();
  const pool = new Pool(poolConfig(url, 1));
  try {
    const processed = await runDueJobs(await now(), { db: drizzle(pool, { schema }), deadline: wallNowMs() + 40_000 });
    return Response.json({ processed });
  } finally {
    await pool.end();
  }
}
