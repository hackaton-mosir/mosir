"use client";

import { useCallback, useEffect, useState } from "react";
import type { z } from "zod";
import { api } from "./api";

/** Schedule after completion to avoid overlapping requests on slow connections. */
export function useResource<T>(
  path: string,
  schema: z.ZodType<T>,
  interval?: number,
) {
  const [revision, setRevision] = useState(0);
  const [state, setState] = useState<{
    path: string;
    data?: T;
    error?: unknown;
    loading: boolean;
    receivedAt?: number;
  }>({ path, loading: true });
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function read() {
      try {
        const data = await api(path, schema, { signal: controller.signal });
        if (!controller.signal.aborted)
          setState({ path, data, loading: false, receivedAt: Date.now() });
      } catch (error) {
        if (!controller.signal.aborted)
          setState((old) => ({
            ...(old.path === path ? old : { path }),
            error,
            loading: false,
          }));
      }
      if (interval && !controller.signal.aborted)
        timer = setTimeout(read, interval);
    }
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [path, schema, interval, revision]);
  return {
    data: state.path === path ? state.data : undefined,
    error: state.path === path ? state.error : undefined,
    loading: state.path !== path || state.loading,
    receivedAt: state.path === path ? state.receivedAt : undefined,
    refresh,
  };
}
