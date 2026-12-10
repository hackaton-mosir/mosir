"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { CTA_CLASS, CTA_SECONDARY_CLASS } from "@/components/portal/ui";

export function PaymentSubmit({ reject = false }: { readonly reject?: boolean }) {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending} variant={reject ? "outline" : "default"} className={reject ? `${CTA_SECONDARY_CLASS} border-input` : CTA_CLASS}>
    {pending ? "Przetwarzanie…" : reject ? "Odrzuć" : "Zapłać"}
  </Button>;
}
