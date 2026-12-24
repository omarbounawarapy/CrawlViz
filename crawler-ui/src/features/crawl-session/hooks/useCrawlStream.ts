import { useRef, useEffect, useCallback } from "react";
import type { CrawlDispatch } from "../model/crawlEvents";
import { normalizeEvent } from "../model/normalizeEvent";

const FIRST_RETRY_MS = 1000;
const LONGEST_RETRY_MS = 15000;
// How long a started crawl may take to open its feed: it loads its models first.
const FEED_EXPECTED_MS = 180_000;

/**
 * Feeds the crawl's live messages to `dispatch`, reconnecting with backoff.
 *
 * `findUrl` answers with the feed's address and is asked before every try, as the port is a setting
 * and a run can have its own. When it fails, the backend is down and the try counts as a failed one.
 * A null `findUrl` opens nothing.
 *
 * Returns `expectFeed`, to call when a crawl was started: the feed exists only while a crawl runs,
 * and after an idle hour the next try is 15 seconds away, longer than a short crawl lives. It tries
 * at once and then every second until the feed opens.
 */
export function useCrawlStream(dispatch: CrawlDispatch, findUrl: (() => Promise<string>) | null): () => void {
  const wsRef = useRef<WebSocket | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const retryDelay = useRef(FIRST_RETRY_MS);
  const expectedUntil = useRef(0);
  const alive = useRef(true);
  // Counts the tries, so an address that arrives after a newer try or an unmount is dropped.
  const attempt = useRef(0);
  // Reconnect-with-backoff calls connect() from within connect()'s own
  // onclose handler. Holding the latest connect in a ref (rather than
  // referencing the `connect` binding directly) keeps that recursive call
  // from being a static reference-before-declaration.
  const connectRef = useRef<(() => Promise<void>) | null>(null);

  const connect = useCallback(async () => {
    if (!alive.current || findUrl === null) return;
    const thisAttempt = ++attempt.current;
    const isCurrent = () => alive.current && thisAttempt === attempt.current;
    const retryLater = () => {
      retryTimer.current = setTimeout(() => void connectRef.current?.(), retryDelay.current);
      retryDelay.current =
        Date.now() < expectedUntil.current ? FIRST_RETRY_MS : Math.min(retryDelay.current * 2, LONGEST_RETRY_MS);
    };
    try {
      const url = await findUrl();
      if (!isCurrent()) return;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        retryDelay.current = FIRST_RETRY_MS;
        expectedUntil.current = 0;
        dispatch({ type: "__WS_CONNECTED" });
      };

      ws.onmessage = ({ data }: MessageEvent<string>) => {
        if (wsRef.current !== ws) return;
        const event = normalizeEvent(data);
        if (event) dispatch(event);
      };

      ws.onclose = () => {
        // A socket that has been replaced (StrictMode's mount/unmount/mount
        // closes the first one after the second is already live) must not
        // dispatch or reconnect, or every event would arrive twice.
        if (!alive.current || wsRef.current !== ws) return;
        dispatch({ type: "__WS_DISCONNECTED" });
        retryLater();
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      // No address (the API client announces a backend that is down) or one that cannot be opened.
      if (isCurrent()) retryLater();
    }
  }, [dispatch, findUrl]);

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  useEffect(() => {
    alive.current = true;
    void connect();
    return () => {
      alive.current = false;
      attempt.current += 1;
      clearTimeout(retryTimer.current);
      const ws = wsRef.current;
      wsRef.current = null; // its onclose must not reconnect
      ws?.close();
    };
  }, [connect]);

  return useCallback(() => {
    expectedUntil.current = Date.now() + FEED_EXPECTED_MS;
    retryDelay.current = FIRST_RETRY_MS;
    clearTimeout(retryTimer.current);
    // An open or opening socket is left alone; its onclose carries on from here.
    if (!wsRef.current || wsRef.current.readyState === WebSocket.CLOSED) void connectRef.current?.();
  }, []);
}
