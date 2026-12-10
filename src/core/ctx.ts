import { db } from "./db";
import { now } from "./clock";
import { createCtx } from "./execution";
import type { Ctx, CtxBase } from "./types";
export type { Ctx, CtxBase, Actor, NewJob } from "./types";
export async function withCtx<T>(base: CtxBase, fn: (ctx: Ctx) => Promise<T>): Promise<T> {
  return (base.db ?? db).transaction(async (tx) => fn(createCtx(tx, { ...base, now: base.now ?? await now(tx) })));
}
