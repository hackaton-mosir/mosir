"use client";

import { useEffect, useRef, useState } from "react";
import {
  DispatchFeedResponseSchema,
  type FeedEvent,
} from "@/src/contracts/api";
import { formatDay, formatTime } from "@/lib/format";
import { api } from "@/components/panel/api";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/panel/shared";
import { feedSince, mergeFeed } from "./feed-values";

const COLORS = {
  info: "bg-muted-foreground",
  success: "bg-state-ok",
  warning: "bg-state-hold",
  error: "bg-state-conflict",
};
const LABELS = {
  info: "Informacja",
  success: "Sukces",
  warning: "Ostrzeżenie",
  error: "Błąd",
};

export function LiveFeed({ path }: { path: string }) {
  const [revision, setRevision] = useState(0);
  const cache = useRef<{ path: string; events: FeedEvent[] }>({
    path,
    events: [],
  });
  const [state, setState] = useState<{
    path: string;
    events: FeedEvent[];
    loading: boolean;
    error?: unknown;
  }>({ path, events: [], loading: true });
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let events = cache.current.path === path ? cache.current.events : [];
    async function read() {
      try {
        const since = feedSince(events);
        const url = `${path}${since ? `?${new URLSearchParams({ since })}` : ""}`;
        const response = await api(url, DispatchFeedResponseSchema, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          events = mergeFeed(events, response.events);
          cache.current = { path, events };
          setState({ path, events, loading: false });
        }
      } catch (error) {
        if (!controller.signal.aborted)
          setState({ path, events, loading: false, error });
      }
      if (!controller.signal.aborted) timer = setTimeout(read, 3000);
    }
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [path, revision]);
  const current =
    state.path === path
      ? state
      : { events: [], loading: true, error: undefined };
  return (
    <section aria-label="Dziennik zdarzeń" className="space-y-4">
      {current.loading && <LoadingState />}
      {current.error !== undefined && (
        <ErrorState
          error={current.error}
          retry={() => setRevision((value) => value + 1)}
        />
      )}
      {!current.loading && !current.error && !current.events.length && (
        <EmptyState>
          Brak zdarzeń. Nowe wpisy pojawią się automatycznie.
        </EmptyState>
      )}
      <ol className="divide-y">
        {current.events.map((event) => (
          <li key={event.id} className="flex gap-3 py-4">
            <span
              className={`mt-1.5 size-2 shrink-0 rounded-full ${COLORS[event.severity]}`}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm wrap-break-word">{event.text}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                <span className="sr-only">{LABELS[event.severity]} · </span>
                <time dateTime={event.at}>
                  {formatDay(event.at)}, {formatTime(event.at)}
                </time>
              </p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
