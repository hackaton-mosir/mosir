import "server-only";
import { connection } from "next/server";
import * as portal from "@/src/server/portal";
import type { SearchFilters } from "./types";
export type * from "./types";
export type { NearbyAlternative } from "./nearby";
export { PAYMENT_HOLD_MINUTES } from "./core";
export async function searchListings(filters: SearchFilters = {}) { await connection(); return portal.searchListings(filters, await portal.facilityCatalog()); }
export async function getListing(slug: string) { await connection(); return portal.getListing(slug, await portal.facilityCatalog()); }
export async function getAvailability(slug: string) { await connection(); return portal.getAvailability(slug); }
export async function quote(slug: string, start: string, slots: number) { await connection(); return portal.quote(slug, start, slots); }
export async function findNearby(slug: string, start: string, slots: number) { await connection(); return portal.findNearby(slug, start, slots, await portal.facilityCatalog()); }
export async function getReservation(token: string) { await connection(); return portal.getReservation(token); }
