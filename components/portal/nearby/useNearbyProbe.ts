"use client";

import { useCallback, useRef, useState } from "react";

import { findNearbyAction } from "@/lib/portal/actions";
import type { NearbyAlternative } from "@/lib/portal/nearby";

export type NearbyProbe =
  | { readonly status: "idle" }
  | { readonly status: "loading"; readonly slotId: string; readonly start: string }
  | { readonly status: "done"; readonly slotId: string; readonly start: string; readonly alternatives: readonly NearbyAlternative[] }
  | { readonly status: "error"; readonly slotId: string; readonly start: string };

const IDLE: NearbyProbe = { status: "idle" };

/** Asks the server which facilities nearby are free when the tapped slot is not. A newer tap wins. */
export function useNearbyProbe(slug: string) {
  const [probe, setProbe] = useState<NearbyProbe>(IDLE);
  const latest = useRef(0);

  const select = useCallback((slotId: string, start: string) => {
    const request = ++latest.current;
    setProbe({ status: "loading", slotId, start });
    findNearbyAction(slug, start, 1).then(
      (result) => {
        if (request !== latest.current) return;
        setProbe("error" in result ? { status: "error", slotId, start } : { status: "done", slotId, start, alternatives: result });
      },
      () => { if (request === latest.current) setProbe({ status: "error", slotId, start }); },
    );
  }, [slug]);

  const clear = useCallback(() => { latest.current++; setProbe(IDLE); }, []);

  return { probe, select, clear } as const;
}
