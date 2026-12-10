"use client";

import { LiveFeed } from "@/components/dispatch/feed";
import { facilityPath } from "./api";
import { FacilityHeading, FacilityNav } from "./shared";

export function EventsScreen({ id }: { id: string }) {
  return (
    <>
      <FacilityHeading id={id} title="Dziennik zdarzeń">
        <p className="text-muted-foreground">
          Historia dostępu, rezerwacji i zmian. Aktualizacja co 3 sekundy.
        </p>
      </FacilityHeading>
      <FacilityNav id={id} active="zdarzenia" />
      <div className="max-w-4xl">
        <LiveFeed path={`${facilityPath(id)}/events`} />
      </div>
    </>
  );
}
