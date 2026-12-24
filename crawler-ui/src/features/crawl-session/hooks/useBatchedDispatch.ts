import { useCallback, useEffect, useRef } from "react";
import type { CrawlDispatch, CrawlEvent, EventDispatch } from "../model/crawlEvents";

/**
 * Wraps a reducer dispatch so a burst of events renders once per animation frame.
 * A big crawl emits hundreds of events a second; dispatching each one re-renders the
 * app and re-joins the whole graph every time.
 */
export function useBatchedDispatch(dispatch: CrawlDispatch): EventDispatch {
  const queue = useRef<CrawlEvent[]>([]);
  const frame = useRef(0);

  const flush = useCallback(() => {
    frame.current = 0;
    const events = queue.current;
    if (events.length === 0) return;
    queue.current = [];
    dispatch({ type: "__BATCH", events });
  }, [dispatch]);

  useEffect(
    () => () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    },
    [],
  );

  return useCallback(
    (event: CrawlEvent) => {
      queue.current.push(event);
      if (!frame.current) frame.current = requestAnimationFrame(flush);
    },
    [flush],
  );
}
