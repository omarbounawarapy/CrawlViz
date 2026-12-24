import { useEffect } from "react";
import type { EventDispatch } from "../../features/crawl-session";
import { sampleMessages } from "./sampleEvents";
import { wantedPages } from "./sampleTree";

const MS_PER_SECOND = 1000;

/** Plays the sample crawl through `dispatch`, as if a crawl sent it. */
export function useSampleCrawl(dispatch: EventDispatch, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return undefined;
    const timers = sampleMessages(wantedPages(window.location.search)).map(({ afterMs, at }) =>
      setTimeout(() => {
        const now = Date.now();
        dispatch({ ...at(now / MS_PER_SECOND), _receivedAt: now });
      }, afterMs),
    );
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [dispatch, enabled]);
}
