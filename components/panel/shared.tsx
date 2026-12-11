"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { LogOut, ArrowUpRight, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Toaster } from "@/components/ui/sonner";
import {
  command,
  errorMessage,
  facilityHref,
  PanelApiError,
  PanelFacilitiesResponseSchema,
} from "./api";
import { StaffSessionResponse } from "@/src/contracts/staff";
import { useResource } from "./use-resource";

export function PanelFrame({
  children,
  login = false,
}: {
  children: ReactNode;
  login?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function logout(everywhere = false) {
    setBusy(true);
    try {
      await command(everywhere ? "/panel/session/revoke-all" : "/panel/session", everywhere ? "POST" : "DELETE");
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Clear sensitive client state when the staff session ends.
      window.location.assign("/panel/logowanie");
    } catch (error) {
      setError(error);
      setBusy(false);
    }
  }
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-8">
          <Link href="/panel" className="mk-heading text-xl">
            Sport po dzwonku
            <span className="mt-1 block font-sans text-xs font-medium tracking-normal text-muted-foreground">
              MOSiR Lublin · panel zespołu
            </span>
          </Link>
          <nav
            aria-label="Nawigacja główna"
            className="flex flex-wrap items-center gap-2"
          >
            {!login && (
              <>
                <Link
                  className="rounded-lg px-3 py-3 text-sm font-semibold hover:bg-muted"
                  href="/panel"
                >
                  Obiekty
                </Link>
                <Link
                  className="rounded-lg px-3 py-3 text-sm font-semibold hover:bg-muted"
                  href="/panel/raport"
                >
                  Raport
                </Link>
                <OperatorLinks />
                <Link
                  className="rounded-lg px-3 py-3 text-sm font-semibold hover:bg-muted"
                  href="/dyspozytor"
                >
                  Dyspozytor
                </Link>
              </>
            )}
            <Link
              className="flex items-center gap-1 px-3 py-3 text-sm text-muted-foreground"
              href="/"
            >
              Portal <ArrowUpRight className="size-4" aria-hidden />
            </Link>
            {!login && (
              <>
                <Button
                  variant="ghost"
                  className="h-11"
                  disabled={busy}
                  onClick={() => logout(true)}
                >
                  Wyloguj na wszystkich urządzeniach
                </Button>
                <Button
                  variant="outline"
                  className="h-11"
                  disabled={busy}
                  onClick={() => logout()}
                >
                  <LogOut className="size-4" aria-hidden />
                  {busy ? "Wylogowywanie…" : "Wyloguj"}
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-8 sm:px-8"
      >
        {error !== undefined && (
          <ErrorState
            error={error}
            retry={() => {
              setError(undefined);
              router.refresh();
            }}
          />
        )}
        {children}
      </main>
      <Toaster theme="light" richColors />
    </div>
  );
}

export function PageHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="space-y-3">
      {eyebrow && (
        <p className="text-xs font-semibold tracking-widest text-muted-foreground uppercase">
          {eyebrow}
        </p>
      )}
      <h1 className="mk-heading text-3xl sm:text-4xl">{title}</h1>
      {children}
    </div>
  );
}

export function FacilityHeading({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children?: ReactNode;
}) {
  const { data } = useResource(
    "/panel/facilities",
    PanelFacilitiesResponseSchema,
  );
  const facility = data?.items.find(
    (item) => item.slug === id || item.id === id,
  );
  return (
    <PageHeading
      eyebrow={
        facility
          ? `${facility.schoolName} · ${facility.name}`
          : "Zarządzanie obiektem"
      }
      title={title}
    >
      {children}
    </PageHeading>
  );
}

export function FacilityNav({
  id,
  active,
}: {
  id: string;
  active: "ustawienia" | "rezerwacje" | "zdarzenia" | "grafiki" | "plan";
}) {
  return (
    <nav
      aria-label="Sekcje obiektu"
      className="flex gap-2 overflow-x-auto border-b"
    >
      {(
        [
          ["ustawienia", "Ustawienia"],
          ["grafiki", "Grafiki i dane"],
          ["rezerwacje", "Rezerwacje"],
          ["zdarzenia", "Dziennik zdarzeń"],
          ["plan", "Plan obiektu (DSL)"],
        ] as const
      ).map(([key, label]) => (
        <Link
          key={key}
          href={`${facilityHref(id)}/${key}`}
          aria-current={key === active ? "page" : undefined}
          className={`shrink-0 border-b-[3px] px-4 py-3 text-sm font-semibold ${key === active ? "border-primary" : "border-transparent text-muted-foreground hover:text-foreground"}`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function LoadingState() {
  return (
    <div role="status" className="space-y-3">
      <span className="sr-only">Ładowanie danych…</span>
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}

export function ErrorState({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4"
    >
      <p className="text-sm text-destructive">{errorMessage(error)}</p>
      {error instanceof PanelApiError && error.status === 401 ? (
        <Link className="underline" href="/panel/logowanie">
          Zaloguj się
        </Link>
      ) : (
        retry && (
          <Button variant="outline" className="h-11" onClick={retry}>
            <RefreshCw className="size-4" aria-hidden />
            Ponów
          </Button>
        )
      )}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

function OperatorLinks() {
  const { data } = useResource("/panel/session", StaffSessionResponse);
  if (data?.user.role !== "operator") return null;
  return <><Link className="rounded-lg px-3 py-3 text-sm font-semibold hover:bg-muted" href="/panel/konta">Konta personelu</Link><Link className="rounded-lg px-3 py-3 text-sm font-semibold hover:bg-muted" href="/panel/szkoly">Szkoły i obiekty</Link></>;
}
