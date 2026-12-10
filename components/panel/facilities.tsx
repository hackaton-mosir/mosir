"use client";

import Link from "next/link";
import { ArrowUpRight, School } from "lucide-react";
import { Card } from "@/components/ui/card";
import { PanelFacilitiesResponseSchema, facilityHref } from "./api";
import { useResource } from "./use-resource";
import { EmptyState, ErrorState, LoadingState, PageHeading } from "./shared";

const TYPES = { orlik: "Orlik", sala: "Sala gimnastyczna", basen: "Basen" };

export function FacilitiesScreen() {
  const { data, error, loading, refresh } = useResource(
    "/panel/facilities",
    PanelFacilitiesResponseSchema,
  );
  return (
    <>
      <PageHeading eyebrow="Twoja przestrzeń pracy" title="Obiekty">
        <p className="max-w-xl text-muted-foreground">
          Kalendarze, ustawienia i historia szkolnych obiektów sportowych.
        </p>
      </PageHeading>
      {loading && <LoadingState />}
      {error !== undefined && <ErrorState error={error} retry={refresh} />}
      {data?.items.length === 0 && (
        <EmptyState>
          Do Twojego konta nie przypisano jeszcze obiektów.
        </EmptyState>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.items.map((facility) => (
          <Card key={facility.id} className="mk-surface gap-5 p-6">
            <div className="flex items-center justify-between gap-3">
              <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold">
                {TYPES[facility.type]}
              </span>
              <School className="size-5 text-muted-foreground" aria-hidden />
            </div>
            <div>
              <h2 className="mk-heading text-2xl">{facility.name}</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {facility.schoolName}
              </p>
            </div>
            <nav
              aria-label={`Zarządzaj: ${facility.name}`}
              className="mt-auto flex flex-col divide-y"
            >
              {(
                [
                  ["rezerwacje", "Kalendarz rezerwacji"],
                  ["ustawienia", "Ustawienia"],
                  ["zdarzenia", "Dziennik zdarzeń"],
                ] as const
              ).map(([key, label]) => (
                <Link
                  key={key}
                  className="flex items-center justify-between py-3 text-sm font-semibold hover:underline"
                  href={`${facilityHref(facility.slug)}/${key}`}
                >
                  {label}
                  <ArrowUpRight className="size-4" aria-hidden />
                </Link>
              ))}
            </nav>
          </Card>
        ))}
      </div>
    </>
  );
}
