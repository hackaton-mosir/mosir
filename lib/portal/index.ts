import "server-only";

import { connection } from "next/server";
import { createPortal, createPortalStore, type PortalStore } from "./core";
import type { CreateReservationInput, SearchFilters } from "./types";

export type * from "./types";
export { DEMO_WEEK_START, PAYMENT_HOLD_MINUTES } from "./core";

const globalStore = globalThis as typeof globalThis & { __mosirPortalV1?: PortalStore };

function portal() {
  // Store data, not functions, on globalThis: dev HMR reloads the implementation.
  globalStore.__mosirPortalV1 ??= createPortalStore(Date.now());
  return createPortal({ store: globalStore.__mosirPortalV1 });
}

/** Request-time reads: availability and countdowns must never be prerendered/cached. */
export async function searchListings(filters: SearchFilters = {}) {
  await connection();
  return portal().searchListings(filters);
}

export async function getListing(slug: string) {
  await connection();
  return portal().getListing(slug);
}

export async function getAvailability(slug: string) {
  await connection();
  return portal().getAvailability(slug);
}

export async function quote(slug: string, start: string, slots: number) {
  await connection();
  return portal().quote(slug, start, slots);
}

export async function getReservation(token: string) {
  await connection();
  return portal().getReservation(token);
}

// Mutation implementations remain server-only. Browser callers use actions.ts.
export async function createReservation(input: CreateReservationInput) {
  return portal().createReservation(input);
}

export async function payReservation(token: string) {
  return portal().payReservation(token);
}

export async function rejectPayment(token: string) {
  return portal().rejectPayment(token);
}
