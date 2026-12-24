import { useEffect } from "react";
import { fetchStatusBoard } from "../api";
import type { EventDispatch } from "../model/crawlEvents";
import type { CrawlState } from "../model/crawlState";

/**
 * Catches up on the status board when the live feed opens: the feed sends only changes, so a page
 * opened mid-crawl would not know what became ready or failed before it. Live entries win.
 */
export function useStatusBoard(
  connectionStatus: CrawlState["connectionStatus"],
  dispatch: EventDispatch,
  { enabled = true }: { enabled?: boolean } = {},
): void {
  const connected = enabled && connectionStatus === "CONNECTED";
  useEffect(() => {
    if (!connected) return undefined;
    const controller = new AbortController();
    fetchStatusBoard(controller.signal).then(
      (board) => {
        if (board && !controller.signal.aborted) dispatch({ type: "__STATUS_BOARD", board });
      },
      // An unreachable backend is announced by the API client's banner.
      () => {},
    );
    return () => {
      controller.abort();
    };
  }, [connected, dispatch]);
}
