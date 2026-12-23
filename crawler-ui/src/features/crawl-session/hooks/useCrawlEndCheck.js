import { useEffect } from "react";
import { fetchCrawlStatus } from "../api";

const CHECK_INTERVAL_MS = 3000;

/**
 * Notices a crawl that ended without saying so. A crash closes the live feed with no
 * CRAWL_STOPPED, which looks the same as a dropped connection, so while the feed is closed on a
 * running crawl this asks the backend and dispatches `__CRAWL_ENDED` once none is running.
 * It waits during replay, where the state shown is a past one. Turn it off for the sample, which
 * plays with no backend crawl behind it.
 */
export function useCrawlEndCheck(state, dispatch, { enabled = true } = {}) {
  const waiting =
    enabled && state.status === "RUNNING" && state.connectionStatus === "DISCONNECTED" && state._replayIndex == null;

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
    check();
    const id = setInterval(check, CHECK_INTERVAL_MS);
    return () => {
      controller.abort();
      clearInterval(id);
    };
  }, [waiting, dispatch]);
}
