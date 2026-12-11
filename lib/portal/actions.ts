"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import * as portal from "@/src/server/portal";
import type { SeriesPreviewRequest } from "@/src/contracts/api/facilities";
import type { CreateReservationInput } from "./types";
export async function createReservationAction(input: CreateReservationInput) {
  const result = await portal.createReservation(input);
  if (!("error" in result)) { revalidatePath(`/o/${input.slug}`); revalidatePath("/szukaj"); revalidatePath("/"); }
  return result;
}
export async function previewSeriesAction(slug: string, request: SeriesPreviewRequest) { return portal.previewSeries(slug, request); }
export async function payAndReturnAction(token: string) {
  const result = await portal.payReservation(token);
  redirect("error" in result ? `/r/${token}?error=${result.error}` : result.paymentUrl);
}
export async function manageReservationAction(token: string, data: FormData) {
  const action = data.get("operation");
  const id = String(data.get("occurrenceId") ?? "");
  const result = action === "cancel" ? await portal.cancelReservation(token)
    : action === "rebook" ? await portal.rebookReservation(token, id, String(data.get("start") ?? ""))
    : action === "refund" ? await portal.refundReservationOccurrence(token, id) : { error: "validation_failed" };
  revalidatePath(`/r/${token}`); revalidatePath("/szukaj");
  redirect(`/r/${token}${"error" in result ? `?error=${result.error}` : ""}`);
}
/** Read-only: called when a resident taps a blocked slot in the facility calendar. */
export async function findNearbyAction(slug: string, start: string, slots: number) { return portal.findNearby(slug, start, slots, await portal.facilityCatalog()); }
