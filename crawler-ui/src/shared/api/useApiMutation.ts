import { useCallback, useEffect, useRef, useState } from "react";

export interface ApiMutation<A extends unknown[], T> {
  /** Run the change; resolves with the reply, or rejects with the error it also keeps. */
  mutate: (...args: A) => Promise<T>;
  pending: boolean;
  /** Why the last run failed, or null. */
  error: Error | null;
  /** Forget the last error. */
  reset: () => void;
}

/**
 * Send a change to the server (start, save, delete) and track whether it is running and how
 * it failed. No state is set after the component unmounts, so a reply that arrives later is
 * dropped instead of reaching an unmounted component.
 */
export function useApiMutation<A extends unknown[], T>(run: (...args: A) => Promise<T>): ApiMutation<A, T> {
  const runRef = useRef(run);
  const mounted = useRef(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    runRef.current = run;
  });

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const mutate = useCallback(async (...args: A): Promise<T> => {
    setPending(true);
    setError(null);
    try {
      return await runRef.current(...args);
    } catch (reason) {
      const failure = reason instanceof Error ? reason : new Error(String(reason));
      if (mounted.current) setError(failure);
      throw failure;
    } finally {
      if (mounted.current) setPending(false);
    }
  }, []);

  const reset = useCallback(() => {
    setError(null);
  }, []);
  return { mutate, pending, error, reset };
}
