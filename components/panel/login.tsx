"use client";

import { StaffLoginForm } from "./staff-login";
import { sanitizeNext } from "@/lib/auth-next";
import { useState } from "react";
import { ArrowRight, School, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccountsResponseSchema, command } from "./api";
import { useResource } from "./use-resource";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeading,
  PanelFrame,
} from "./shared";

export function LoginScreen() {
  const resource = useResource(
    "/panel/session/accounts",
    AccountsResponseSchema,
  );
  const [selected, setSelected] = useState<string>();
  const [error, setError] = useState<unknown>();
  async function login(userId: string) {
    setSelected(userId);
    setError(undefined);
    try {
      await command("/panel/session", "POST", { userId });
      // Reload also clears the previous user's in-memory client router cache.
      window.location.assign(sanitizeNext(new URLSearchParams(window.location.search).get("next")));
    } catch (error) {
      setError(error);
      setSelected(undefined);
    }
  }
  return (
    <PanelFrame login>
      <div className="mx-auto max-w-xl space-y-8 py-8">
        <PageHeading eyebrow="Dostęp dla zespołu" title="Wybierz konto demo">
          <p className="text-muted-foreground">
            Zarządzaj kalendarzem swojej szkoły lub pracuj jako operator MOSiR.
          </p>
        </PageHeading>
        {resource.loading && <LoadingState />}
        {resource.error !== undefined && (
          <ErrorState error={resource.error} retry={resource.refresh} />
        )}
        {error !== undefined && <ErrorState error={error} />}
        <div className="space-y-3">
          {resource.data?.accounts.map((account) => (
            <Button
              key={account.id}
              variant="outline"
              className="h-auto w-full justify-start gap-4 whitespace-normal p-5 text-left"
              disabled={!!selected}
              onClick={() => login(account.id)}
            >
              {account.role === "operator" ? (
                <ShieldCheck className="size-6 shrink-0" aria-hidden />
              ) : (
                <School className="size-6 shrink-0" aria-hidden />
              )}
              <span className="flex-1">
                <span className="block text-base font-semibold">
                  {account.name}
                </span>
                <span className="mt-1 block text-sm font-normal text-muted-foreground">
                  {account.role === "operator"
                    ? "Operator MOSiR · wszystkie obiekty"
                    : `Dyrektor · ${account.schoolName ?? "szkoła"}`}
                </span>
              </span>
              {selected === account.id ? (
                <span>Logowanie…</span>
              ) : (
                <ArrowRight className="size-5 shrink-0" aria-hidden />
              )}
            </Button>
          ))}
        </div>
        {resource.data?.accounts.length === 0 && (
          <EmptyState>
            Brak kont demo. Konta są dostępne po włączeniu modułów
            demonstracyjnych.
          </EmptyState>
        )}
        <p className="text-xs text-muted-foreground">
          Logowanie demonstracyjne jest dostępne w środowisku prezentacyjnym.
        </p>
        <div className="border-t"><StaffLoginForm /></div>
      </div>
    </PanelFrame>
  );
}
