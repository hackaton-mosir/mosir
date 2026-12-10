"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Nie udało się wykonać operacji. Spróbuj ponownie.";
}

/** One request at a time; stop timers and ignore stale responses when navigating away. */
export function useDevQuery<T>(load: (signal?: AbortSignal) => Promise<T>, interval = 2000) {
  const [snapshot, setSnapshot] = useState<{ data?: T; error?: string; receivedAt: number }>({ receivedAt: 0 });
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const data = await load(controller.signal);
        if (!controller.signal.aborted) setSnapshot({ data, receivedAt: Date.now() });
      } catch (error) {
        if (!controller.signal.aborted) setSnapshot((previous) => ({ ...previous, error: errorMessage(error) }));
      } finally {
        if (!controller.signal.aborted && interval > 0) timer = setTimeout(poll, interval);
      }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [load, interval, revision]);

  return { ...snapshot, loading: !snapshot.data && !snapshot.error, reload };
}

export function useDevAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const running = useRef(false);

  const run = async (operation: () => Promise<string | void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    try { setMessage((await operation()) || undefined); }
    catch (error) { setError(errorMessage(error)); }
    finally { running.current = false; setBusy(false); }
  };
  return { busy, error, message, run };
}
