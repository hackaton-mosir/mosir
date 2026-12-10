"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createReservation, payReservation, rejectPayment } from "./index";
import type { CreateReservationInput } from "./types";

/** Return typed errors to useActionState/client forms without losing entered values. */
export async function createReservationAction(input: CreateReservationInput) {
  const result = await createReservation(input);
  if (!("error" in result)) {
    revalidatePath(`/o/${input.slug}`);
    revalidatePath("/szukaj");
    revalidatePath("/");
  }
  return result;
}

export async function payReservationAction(token: string) {
  const result = await payReservation(token);
  revalidatePath(`/r/${token}`);
  revalidatePath(`/bramka/${token}`);
  return result;
}

export async function rejectPaymentAction(token: string) {
  const result = await rejectPayment(token);
  revalidatePath(`/r/${token}`);
  revalidatePath(`/bramka/${token}`);
  return result;
}

/** Convenience adapters for native server-rendered gateway <form action={...}>. */
export async function payAndReturnAction(token: string) {
  await payReservationAction(token);
  redirect(`/r/${encodeURIComponent(token)}`);
}

export async function rejectAndReturnAction(token: string) {
  await rejectPaymentAction(token);
  redirect(`/r/${encodeURIComponent(token)}`);
}
