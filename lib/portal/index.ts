import "server-only";
import { connection } from "next/server";
import * as portal from "@/src/server/portal";
import { facilityCatalog } from "./catalog";
import type { SearchFilters } from "./types";
export type * from "./types";
export { PAYMENT_HOLD_MINUTES } from "./core";
export async function searchListings(filters: SearchFilters = {}) { await connection(); return portal.searchListings(filters, await facilityCatalog()); }
export async function getListing(slug: string) { await connection(); return portal.getListing(slug, await facilityCatalog()); }
export async function getAvailability(slug: string) { await connection(); return portal.getAvailability(slug); }
export async function quote(slug: string, start: string, slots: number) { await connection(); return portal.quote(slug, start, slots); }
export async function getReservation(token: string) { await connection(); return portal.getReservation(token); }
