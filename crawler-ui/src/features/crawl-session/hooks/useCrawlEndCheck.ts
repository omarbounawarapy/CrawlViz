import { useEffect } from "react";
import { fetchCrawlStatus } from "../api";
import type { CrawlDispatch } from "../model/crawlEvents";
import type { CrawlState } from "../model/crawlState";

const CHECK_INTERVAL_MS = 3000;

/**
 * Notices a crawl that ended without saying so. A crash closes the live feed with no
 * CRAWL_STOPPED, which looks the same as a dropped connection, so while the feed is closed on a
 * running crawl this asks the backend and dispatches `__CRAWL_ENDED` once none is running.
 * It waits during replay, where the state shown is a past one. Turn it off for the sample, which
 * plays with no backend crawl behind it.
 */
export function useCrawlEndCheck(
  state: Pick<CrawlState, "status" | "connectionStatus" | "_replayIndex">,
  dispatch: CrawlDispatch,
  { enabled = true }: { enabled?: boolean } = {},
): void {
  const waiting =
    enabled && state.status === "RUNNING" && state.connectionStatus === "DISCONNECTED" && state._replayIndex === null;

  useEffect(() => {
    if (!waiting) return undefined;
    const controller = new AbortController();
    const check = () =>
      fetchCrawlStatus(controller.signal).then(
        (reply) => {
          if (controller.signal.aborted || reply.running) return;
          dispatch({ type: "__CRAWL_ENDED", crawl_state: reply.crawl_state ?? null });
        },
        // An unreachable backend is announced by the API client's banner; the next check retries.
        () => {},
      );
    void check();
    const id = setInterval(() => void check(), CHECK_INTERVAL_MS);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [waiting, dispatch]);
}
