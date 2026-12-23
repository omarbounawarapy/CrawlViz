import { useCallback, useEffect, useRef, useState } from "react";
import { API_STATUS_EVENT, UnreachableError, isAbortError } from "./http";

export interface ApiResource<T> {
  /** The last loaded value; kept while a reload runs. */
  data: T | undefined;
  /** Why the last load failed, or null. */
  error: Error | null;
  loading: boolean;
  /** Load again with the same key. */
  refetch: () => void;
}

interface Settled<T> {
  /** The request this result belongs to: the key and how many refetches came before it. */
  request: string;
  data: T | undefined;
  error: Error | null;
}

/**
 * Load server data for a component.
 *
 * `key` names what is loaded: a new key loads again and cancels the load it replaces, and a
 * null key loads nothing (for example until a choice is made). `load` gets the signal to pass
 * to the request. The load is cancelled when the component unmounts, and no state is set after
 * that, so a late reply cannot reach an unmounted component.
 *
 * A load that failed because the backend could not be reached runs again as soon as any request
 * gets a reply, so a page opened before the backend was up fills in by itself.
 */
export function useApiResource<T>(key: string | null, load: (signal: AbortSignal) => Promise<T>): ApiResource<T> {
  const loadRef = useRef(load);
  const [generation, setGeneration] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const request = key === null ? null : `${String(generation)}:${key}`;

  useEffect(() => {
    loadRef.current = load;
  });

  useEffect(() => {
    if (request === null) return undefined;
    const controller = new AbortController();
    loadRef.current(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setSettled({ request, data, error: null });
      },
      (reason: unknown) => {
        if (controller.signal.aborted || isAbortError(reason)) return;
        const error = reason instanceof Error ? reason : new Error(String(reason));
        setSettled((previous) => ({ request, data: previous?.data, error }));
      },
    );
    return () => {
      controller.abort();
    };
  }, [request]);

  const refetch = useCallback(() => {
    setGeneration((n) => n + 1);
  }, []);
  const current = settled?.request === request;
  const error = current ? settled.error : null;

  const unreachable = error instanceof UnreachableError;
  useEffect(() => {
    if (!unreachable) return undefined;
    const onStatus = (event: Event) => {
      if ((event as CustomEvent<{ reachable: boolean }>).detail.reachable) refetch();
    };
    window.addEventListener(API_STATUS_EVENT, onStatus);
    return () => {
      window.removeEventListener(API_STATUS_EVENT, onStatus);
    };
  }, [unreachable, refetch]);

  return {
    data: settled?.data,
    error,
    loading: request !== null && !current,
    refetch,
  };
}
