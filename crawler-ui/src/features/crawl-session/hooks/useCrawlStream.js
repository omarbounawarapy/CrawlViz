import { useRef, useEffect, useCallback } from "react";
import { normalizeEvent } from "../model/eventNormalizer";

/** Feeds the crawl's live messages to `dispatch`, reconnecting with backoff. A null URL opens nothing. */
export function useCrawlStream(dispatch, wsUrl = "ws://localhost:8765") {
  const wsRef = useRef(null);
  const retryTimer = useRef(0);
  const retryDelay = useRef(1000);
  const alive = useRef(true);
  // Reconnect-with-backoff calls connect() from within connect()'s own
  // onclose handler. Holding the latest connect in a ref (rather than
  // referencing the `connect` binding directly) keeps that recursive call
  // from being a static reference-before-declaration.
  const connectRef = useRef(null);

  const connect = useCallback(() => {
    if (!alive.current || wsUrl === null) return;
    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        retryDelay.current = 1000;
        dispatch({ type: "__WS_CONNECTED" });
      };

      ws.onmessage = ({ data }) => {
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
        retryTimer.current = setTimeout(() => connectRef.current?.(), retryDelay.current);
        retryDelay.current = Math.min(retryDelay.current * 2, 15000);
      };

      ws.onerror = () => ws.close();
    } catch {
      retryTimer.current = setTimeout(() => connectRef.current?.(), retryDelay.current);
    }
  }, [dispatch, wsUrl]);

  useEffect(() => {
    connectRef.current = connect;
  }, [connect]);

  useEffect(() => {
    alive.current = true;
    connect();
    return () => {
      alive.current = false;
      clearTimeout(retryTimer.current);
      const ws = wsRef.current;
      wsRef.current = null; // its onclose must not reconnect
      ws?.close();
    };
  }, [connect]);
}
